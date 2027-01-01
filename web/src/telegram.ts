type Scheme = "light" | "dark";

// Must match --bg in index.css for each scheme.
const PAGE_BG: Record<Scheme, string> = { light: "#efeff4", dark: "#000000" };

/** Inside Telegram the client's scheme wins; in a plain browser the OS setting does. */
export function syncTheme() {
  const webApp = window.Telegram?.WebApp;
  const inTelegram = Boolean(webApp?.initData);
  const media = matchMedia("(prefers-color-scheme: dark)");

  const apply = () => {
    const scheme: Scheme = inTelegram ? webApp!.colorScheme : media.matches ? "dark" : "light";
    document.documentElement.dataset.theme = scheme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", PAGE_BG[scheme]);
    if (inTelegram && webApp!.isVersionAtLeast("6.1")) {
      webApp!.setHeaderColor(PAGE_BG[scheme]);
      webApp!.setBackgroundColor(PAGE_BG[scheme]);
    }
  };

  apply();
  // Telegram closes a Mini App on a downward swipe, which would fight scrolling and the swipe-back page.
  if (inTelegram && webApp!.isVersionAtLeast("7.7")) webApp!.disableVerticalSwipes();
  if (inTelegram) webApp!.onEvent("themeChanged", apply);
  else media.addEventListener("change", apply);
}

/** Telegram's native header back button, when this client has one. */
export function nativeBackButton() {
  const webApp = window.Telegram?.WebApp;
  return webApp?.initData && webApp.isVersionAtLeast("6.1") ? webApp.BackButton : null;
}

/** A light tick for choices, a success buzz for something finished; silent outside Telegram. */
export function haptic(kind: "select" | "success") {
  const webApp = window.Telegram?.WebApp;
  if (!webApp?.initData || !webApp.isVersionAtLeast("6.1")) return;
  if (kind === "select") webApp.HapticFeedback.selectionChanged();
  else webApp.HapticFeedback.notificationOccurred("success");
}

/** Asks whether the bot may message this person privately; false when refused or not askable here. */
export function askToMessage(): Promise<boolean> {
  const webApp = window.Telegram?.WebApp;
  if (!webApp?.initData || !webApp.isVersionAtLeast("6.9")) return Promise.resolve(false);
  return new Promise((resolve) => webApp.requestWriteAccess(resolve));
}

/** Set when the app was opened from a group's "投票紀錄" button; the server re-checks membership before using it. */
export const openedFromGroup = () => /^c\d+$/.test(window.Telegram?.WebApp?.initDataUnsafe?.start_param ?? "");
