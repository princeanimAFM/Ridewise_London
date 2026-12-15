import { Linking, Platform } from 'react-native';

/**
 * Giving on iPhone happens on the church website, opened in Safari. Apple lets an app that isn't an Apple-approved
 * nonprofit collect offerings only outside the app (App Review Guideline 3.2.2), so on iPhone the app shows no payment
 * details or payment links of its own. Android and the web app keep the full Give screen.
 */
export const givingOnWebsite = Platform.OS === 'ios';
export const WEBSITE_GIVING_URL = 'https://theafmchurch.org/#give';

/** Opens the website's giving section in Safari (not an in-app browser). */
export function openWebsiteGiving() {
  return Linking.openURL(WEBSITE_GIVING_URL).catch(() => {});
}
