import { configureStore } from '@reduxjs/toolkit';
import { baseApi } from './api/baseApi';
import { authReducer } from './features/auth/authSlice';

// The App Router renders on the server too, so create a store per layout instance.
// The signed-in company comes from the Next.js server (see StoreProvider and layout.tsx).
// Nothing is read from or written to the browser's storage, and Redux holds no token.
export function makeStore() {
  return configureStore({
    reducer: {
      auth: authReducer,
      [baseApi.reducerPath]: baseApi.reducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(baseApi.middleware),
    // The store holds the company's account details, so keep it out of Redux DevTools history.
    devTools: false,
  });
}

export type AppStore = ReturnType<typeof makeStore>;
export type RootState = ReturnType<AppStore['getState']>;
export type AppDispatch = AppStore['dispatch'];