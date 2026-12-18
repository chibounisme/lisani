import logo from "../assets/lisani.png";
import { shell } from "../i18n/shell";
import { useI18n } from "../i18n/useI18n";

export function AppLogo() {
  const { language } = useI18n();
  return (
    <img
      className="app-logo"
      src={logo}
      alt={shell[language].appName}
      width="76"
      height="76"
      draggable={false}
    />
  );
}
