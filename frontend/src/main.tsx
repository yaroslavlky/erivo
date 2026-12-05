import { createRoot } from "react-dom/client";
import "@fontsource-variable/geist/wght.css";
import "@fontsource-variable/geist-mono/wght.css";
import { App } from "@/app/app";
import "@/app/styles/globals.css";

createRoot(document.getElementById("root")!).render(<App />);
