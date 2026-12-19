import React from "react";
import ReactDOM from "react-dom/client";
import { inject } from "@vercel/analytics";
import { BrowserRouter } from "react-router-dom";
import App from "./App.jsx";
import { AuthProvider } from "./lib/auth.jsx";
import { dismissSplash } from "./lib/splash.js";
import "./styles/app.css";

// Cookieless page-view analytics, deployed site only (locally the
// /_vercel/insights script doesn't exist and would just 404).
if (import.meta.env.PROD && !/^(localhost|127\.0\.0\.1)$/.test(window.location.hostname)) {
  inject({ mode: "production" });
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <App />
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

dismissSplash();
