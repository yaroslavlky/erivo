import type { i18n } from "i18next";
import { I18nextProvider } from "react-i18next";
import { LandingPage } from "@/pages/landing";

export function App({ i18n }: { i18n: i18n }) {
  return (
    <I18nextProvider i18n={i18n}>
      <LandingPage />
    </I18nextProvider>
  );
}
