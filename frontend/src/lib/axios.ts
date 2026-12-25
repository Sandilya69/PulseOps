// Copyright (c) 2026 PulseOps. All rights reserved.
// Proprietary and confidential - Do not copy or redistribute

import axios from 'axios';

const apiBaseURL = process.env.NEXT_PUBLIC_API_URL ||
  (process.env.NODE_ENV === 'development' ? 'http://localhost:5000/api' : '/api');

// Create a globally configured Axios instance
// Tokens are stored in httpOnly cookies (set by backend on login/refresh).
// The browser sends them automatically with every request — no manual header needed.
export const api = axios.create({
  // Never send production credentials to a localhost HTTP service if the
  // deployment API URL is missing. Production can use an explicit URL or a
  // same-origin /api reverse proxy.
  baseURL: apiBaseURL,
  headers: {
    'Content-Type': 'application/json',
  },
  withCredentials: true, // send cookies cross-origin
});

let isRefreshing = false;
let failedQueue: Array<{
  resolve: (token: string) => void;
  reject: (error: unknown) => void;
}> = [];

const processQueue = (error: unknown, token: string | null = null) => {
  failedQueue.forEach(({ resolve, reject }) => {
    if (error) {
      reject(error);
    } else {
      resolve(token!);
    }
  });
  failedQueue = [];
};

// Response Interceptor: Handle 401 with automatic token refresh
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    const authEndpoint = /\/auth\/(?:login|signup|google|github|forgot-password|reset-password|verify-email)(?:\?|$)/.test(
      originalRequest?.url || ''
    );

    if (error.response?.status === 401 && !authEndpoint && !originalRequest._retry) {
      if (isRefreshing) {
        // Wait for the ongoing refresh to complete
        return new Promise((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(() => {
            return api(originalRequest);
          })
          .catch((err) => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        // Call backend refresh endpoint — backend reads refreshToken from httpOnly cookie
        // and sets a new accessToken httpOnly cookie
        const response = await axios.post(
          `${apiBaseURL.replace(/\/$/, '')}/auth/refresh`,
          {},
          { headers: { 'Content-Type': 'application/json' }, withCredentials: true }
        );

        if (response.data.success) {
          // Process queued requests — browser will send new accessToken cookie automatically
          processQueue(null, 'refreshed');
          return api(originalRequest);
        }

        throw new Error('Refresh failed');
      } catch (refreshError) {
        processQueue(refreshError, null);

        // Clear auth and redirect to login
        if (typeof window !== 'undefined') {
          // Tokens are in httpOnly cookies (cleared by backend on logout),
          // but we also clear local client-side auth state
          if (!window.location.pathname.startsWith('/login')) {
            window.location.replace('/login?redirect=' + encodeURIComponent(window.location.pathname + window.location.search));
          }
        }
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    // Send failed API responses to the shared error page. Keep 401 in the
    // refresh/login flow above so authentication errors do not show twice.
    const status = error.response?.status;
    if (
      typeof window !== 'undefined' &&
      typeof status === 'number' &&
      status >= 400 &&
      !authEndpoint &&
      !originalRequest?.url?.endsWith("/analysis") &&
      !window.location.pathname.startsWith('/error')
    ) {
      window.location.assign(`/error?status=${status}`);
    }

    return Promise.reject(error);
  }
);
