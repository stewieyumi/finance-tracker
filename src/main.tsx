import React from "react";
import ReactDOM from "react-dom/client";


import App from "./App";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { registerServiceWorker } from "./utils/registerServiceWorker";
import "./index.css";

registerServiceWorker();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <GoogleOAuthProvider clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID || ""}>
    <App />
  </GoogleOAuthProvider>
  </React.StrictMode>
);
