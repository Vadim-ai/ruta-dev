package com.tetris.api;

import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Bounded per-client fixed-window rate limiter to protect endpoints from abuse.
 */
public final class RateLimiter {
    private static final int MAX_TRACKED_CLIENTS = 10_000;

    private final int maxRequestsPerWindow;
    private final long windowMillis;
    private final ConcurrentHashMap<String, WindowCounter> counters = new ConcurrentHashMap<>();

    public RateLimiter(int maxRequestsPerWindow, long windowMillis) {
        if (maxRequestsPerWindow <= 0 || windowMillis <= 0) {
            throw new IllegalArgumentException("Rate limiter parameters must be positive");
        }
        this.maxRequestsPerWindow = maxRequestsPerWindow;
        this.windowMillis = windowMillis;
    }

    public boolean allow(String clientKey) {
        String key = (clientKey == null || clientKey.isEmpty()) ? "unknown" : clientKey;
        long now = System.currentTimeMillis();

        if (counters.size() >= MAX_TRACKED_CLIENTS && !counters.containsKey(key)) {
            pruneExpired(now);
            if (counters.size() >= MAX_TRACKED_CLIENTS) {
                return false;
            }
        }

        WindowCounter counter = counters.computeIfAbsent(key, k -> new WindowCounter(now));
        synchronized (counter) {
            if (now - counter.windowStartMillis >= windowMillis) {
                counter.windowStartMillis = now;
                counter.count = 1;
                return true;
            }
            if (counter.count >= maxRequestsPerWindow) {
                return false;
            }
            counter.count++;
            return true;
        }
    }

    private void pruneExpired(long now) {
        Iterator<Map.Entry<String, WindowCounter>> it = counters.entrySet().iterator();
        while (it.hasNext()) {
            Map.Entry<String, WindowCounter> entry = it.next();
            WindowCounter c = entry.getValue();
            synchronized (c) {
                if (now - c.windowStartMillis >= windowMillis) {
                    it.remove();
                }
            }
        }
    }

    private static final class WindowCounter {
        long windowStartMillis;
        int count;

        WindowCounter(long windowStartMillis) {
            this.windowStartMillis = windowStartMillis;
        }
    }
}
