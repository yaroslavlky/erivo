import { hydrateRoot } from "react-dom/client";
import { App } from "@/app/app";
import { createI18n } from "@/shared/i18n";
import "@/pages/landing/landing.css";

const language = document.documentElement.lang === "en" ? "en" : "ru";
const root = document.getElementById("root");
if (root) {
  void createI18n(language).then(i18n => hydrateRoot(root, <App i18n={i18n} />));
}
