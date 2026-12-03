import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";

// The initial public HTML is readable without JavaScript. React now owns the
// page and MarketingPage owns its styles; never leak those into the private app.
document.getElementById("oslr-prerender-css")?.remove();
document.getElementById("oslr-prerender-font")?.remove();
document.documentElement.classList.remove("oslr-site");
const root = document.getElementById("root");
if (root) createRoot(root).render(<App />);
