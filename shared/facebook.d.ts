export function suggestFanpageId(name: string, reserved?: Set<string>): string;
export function normalizeFacebookUrl(value?: string | null): string | null;
export function facebookPageId(page: { facebook_page_id?: string | null; facebook_url?: string | null }): string | null;
export function facebookAvatar(value?: string | null): string | null;
