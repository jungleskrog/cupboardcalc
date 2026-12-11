// Public settings. The OAuth client id is public by design (it identifies the app, it is not a secret).
// It is the Google Cloud OAuth client shared with Tsundoku Tracker; CupboardCalc's addresses are added to it (docs/14 step 1a).
export const GOOGLE_CLIENT_ID = "90052561384-iaq09jidnna806ca2jojrelg5tv82jck.apps.googleusercontent.com";
export const APP_VERSION = "0.20.0 · her recipes kept whole, notebook page, remove; Rich buys nothing";

/** Where Google sends the cook back to: this app's folder (https://jungleskrog.github.io/cupboardcalc/ or http://localhost:8732/). */
export const redirectUri = () => location.origin + location.pathname.replace(/[^/]*$/, "");
