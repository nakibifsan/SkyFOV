/**
 * Central application configuration for SkyFOV contact, feedback, and donation.
 * Mirrors E:\github\Pegasi\src\config\app.ts so the same workflow and webhook
 * monitoring app can be used across both projects.
 */
export const APP_NAME = 'SkyFOV';

export const CONTACT_INFO = {
  phoneDisplay: '+880 1522-126898',
  phoneHref: 'tel:+8801522126898',
  email: 'visuals@nakibifsan.com',
  githubUrl: 'https://github.com/nakibifsan/',
  githubHandle: 'github.com/nakibifsan',
  repoIssuesUrl: 'https://github.com/nakibifsan/SkyFOV/issues/new',
  donationUrl: 'https://www.supportkori.com/nakibifsan',
  supportKoriUnitBdt: 100,
  defaultUsdToBdtRate: 122,
  /**
   * Optional personalized webhook endpoint URL for monitoring bug reports,
   * feature ideas, and donation checkout events. Leave empty to disable.
   */
  webhookUrl: '',
  /**
   * Optional PayPal REST App Client ID from https://developer.paypal.com (starts with "A...").
   * When set, SkyFOV uses PayPal Smart Buttons to charge the EXACT chosen USD amount inline.
   */
  paypalRestClientId: '',
  /** No-Code PayPal Hosted Buttons SDK (used automatically when paypalRestClientId is empty). */
  paypalHostedSdkUrl:
    'https://www.paypal.com/sdk/js?client-id=BAA4cz1RGxB4BabcjrnmKkzcqJaKnOQF0lLB5KhVbB9eQ_3btANEmbV6KUDMPoJLwG95R75y7uF2JyGOTE&components=hosted-buttons&disable-funding=venmo&currency=USD',
  paypalOnceButtonId: 'N2XT9E6TNVHP2',
  paypalMonthlyButtonId: 'N2XT9E6TNVHP2',
  paypalOnceActionUrl: 'https://www.paypal.com/ncp/payment/N2XT9E6TNVHP2',
  paypalMonthlyActionUrl: 'https://www.paypal.com/ncp/payment/N2XT9E6TNVHP2',
  donationPresetsUsd: [5, 10, 25, 50, 100, 250] as const,
  donationPresetsBdt: [100, 300, 500, 1000, 2500, 5000] as const,
} as const;
