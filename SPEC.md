# Ruta — Language Specification v0.1

**Ruta** (`.ruta`) — это open-source язык программирования, спроектированный в первую очередь для **ИИ-агентов** (LLM), но прозрачный и читаемый для человека.

Он объединяет:
- **Лаконичность Python** (отступы в 2 пробела, без `;` и `{}` — минимум токенов, 95% знакомо любой LLM).
- **Типы TypeScript** (строгие структурные типы, union-типы, литералы, без `any` и `null`-сюрпризов).
- **Явные ошибки и каноничность Go** (`Result<T, E>` + оператор `?` вместо скрытых исключений и `if err != nil`).
- **Безопасность по умолчанию (анти-PHP)** (Taint-tracking в типах + Capability-based security + лимиты ресурсов).

Компилируется в чистый, идиоматичный **TypeScript** (с возможностью `eject` в любой момент).

---

## 1. Почему такой синтаксис (BPE-оптимизация)

1. **Отступы (2 пробела) вместо `{}`** — экономия отдельных токенов закрывающих скобок и строк.
2. **Нет точек с запятой `;` и лишних `import`** — встроенные безопасные модули (`db`, `http`, `parse`, `sanitize`, `html`, `fs`, `env`, `crypto`) доступны напрямую при наличии capability в `uses`.
3. **Знакомые 1-токенные ключевые слова** (`fn`, `type`, `uses`, `limit`, `return`, `if`, `else`, `err`, `ok`) — не путают токенизатор и не ломают знания LLM из pre-training.
4. **Локальный вывод типов** — типы указываются только на границе функции и в `type`.
5. **Операторы `?` (проброс ошибки) и `??` (fallback)** — заменяют 3–5 строк бойлерплейта Go/TS.

---

## 2. Базовый синтаксис

```ruta
type User = { id: Uuid, name: str, role: "admin" | "user" }
type UserErr = NotFound | InvalidUuid | DbError

fn get_user(raw_id: Untrusted<str>) -> Result<User, UserErr>
  uses db.read<Users>
  limit time=500ms, mem=16mb
:
  id = parse.uuid(raw_id)?
  row = db.one("SELECT id, name, role FROM users WHERE id = $1", id)?
  return row ?? err(NotFound)
```

---

## 3. Модель безопасности (Secure by Construction)

### 3.1. Taint Tracking (`Untrusted<T>`)
Любой внешний ввод (HTTP-параметры, тело запроса, заголовки, вебхуки) имеет тип `Untrusted<T>`.
- Передача `Untrusted<T>` в опасные sink-функции (`db.*`, `html.raw`, `shell.*`, `fs.*`, `http.*`) **запрещена на этапе компиляции** (`TAINT_VIOLATION`).
- Конкатенация `Untrusted<str>` в SQL/HTML-строку **запрещена** (`INJECTION_RISK`).
- Снять метку `Untrusted` можно **только** через встроенные верифицированные парсеры/санитайзеры:
  - `parse.uuid(x)`, `parse.int(x)`, `parse.email(x)`, `parse.enum(x, ...)`
  - `sanitize.html(x)`, `sanitize.path(x)`, `sanitize.text(x)`, `sanitize.url(x)`

### 3.2. Capability-Based Security (`uses`)
По умолчанию любая функция — **чистая (pure)**. Она не имеет доступа к БД, сети, файлам и переменным окружения.
Чтобы использовать внешний ресурс, функция обязана объявить capability в заголовке:
- `uses db.read<Table>` / `uses db.write<Table>`
- `uses http.get<"api.stripe.com">` / `uses http.post<"...">`
- `uses fs.read<"/data">` / `uses fs.write<"/tmp">`
- `uses env.read<"STRIPE_KEY">`

Вызов эффекта без объявленного capability — ошибка компиляции `CAPABILITY_DENIED`.

### 3.3. Запрещённые конструкции
В Ruta физически отсутствуют и блокируются компилятором (`UNSAFE_CONSTRUCT`):
- `eval`, `exec`, `Function`
- тип `any`
- динамический импорт и мутабельные глобальные переменные

### 3.4. Ресурсные квоты (`limit`)
`limit time=500ms, mem=16mb` компилируется в жёсткий таймаут (`AbortSignal.timeout(500)`) и проверку бюджета выполнения — защита от зависаний и DoS.

---

## 4. Машиночитаемая диагностика для агентов (`--json`)

Вместо длинных текстовых логов компилятор возвращает компактный JSON:

```json
{
  "ok": false,
  "diagnostics": [
    {
      "code": "TAINT_VIOLATION",
      "severity": "error",
      "line": 7,
      "col": 18,
      "message": "Untrusted value 'raw_id' cannot be passed directly to 'db.one'",
      "fix": "Sanitize first: id = parse.uuid(raw_id)?"
    }
  ]
}
```
Агент исправляет ошибку за **1 итерацию** вместо 5–8.
