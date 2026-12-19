export const THEME_KEY = "cohortly:theme";

/**
 * Runs in the page head before anything is drawn, so a dark page never flashes white.
 * A saved choice wins; on a first visit the system setting decides.
 */
export const themeScript = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="dark"&&t!=="light"){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.dataset.theme=t}catch(e){}})()`;
