import { BaseError } from "viem";

/**
 * RPC providers put the API key in the URL's path (`/v2/<key>`) or query
 * (`?apikey=<key>`), and the RPC client quotes the whole URL in its error
 * messages, removing only `user:pass`. Errors show only the scheme, host and
 * port of the URLs the user gave; other URLs, such as documentation links or
 * the local devnet's, are left as they are.
 */

const REDACTED = "<redacted>";

/** The options whose value is an RPC URL, which may hold an API key. */
const URL_OPTIONS = ["--fork-url", "--rpc-url"] as const;

/** The redacted form of a parsed URL, or the URL itself when it has nothing to hide. */
const redactParsed = (parsed: URL, url: string): string => {
    const hasSecretParts =
        parsed.username !== "" ||
        parsed.password !== "" ||
        (parsed.pathname !== "" && parsed.pathname !== "/") ||
        parsed.search !== "" ||
        parsed.hash !== "";
    return hasSecretParts
        ? `${parsed.protocol}//${parsed.host}/${REDACTED}`
        : url;
};

/**
 * Keep the scheme, host and port of a URL, dropping its credentials, path,
 * query and fragment, which may hold an API key.
 * @param url URL to redact
 * @returns the redacted URL, or a placeholder when it can't be parsed
 */
export const redactUrl = (url: string): string => {
    try {
        return redactParsed(new URL(url), url);
    } catch {
        return REDACTED;
    }
};

/**
 * The value as an RPC URL, if it is one: an http(s) URL with a host. Any
 * trimmed URL `assertRpcUrl` accepts is one, so each is redacted.
 */
const parseRpcUrl = (url: string): URL | undefined => {
    try {
        const parsed = new URL(url);
        return ["http:", "https:"].includes(parsed.protocol) &&
            parsed.host !== ""
            ? parsed
            : undefined;
    } catch {
        return undefined;
    }
};

/**
 * The forms of a URL an error message may quote, each with its redacted text:
 * trimmed, as the RPC client is given it, normalized by the URL parser, and
 * that without its credentials. Padding around a quoted form is kept. A value
 * that isn't an RPC URL, or has nothing to hide, has none, as its text could
 * match plain words.
 */
const quotedForms = (url: string): [string, string][] => {
    const trimmed = url.trim();
    const parsed = parseRpcUrl(trimmed);
    if (!parsed) {
        return [];
    }
    const redacted = redactParsed(parsed, trimmed);
    if (redacted === trimmed) {
        return [];
    }
    const forms = new Set([trimmed, parsed.toString()]);
    parsed.username = "";
    parsed.password = "";
    forms.add(parsed.toString());
    return [...forms].map((form) => [form, redacted]);
};

/**
 * Escape the characters that are special in a regular expression, so a URL
 * matches literally, as {@link https://developer.mozilla.org/en-US/docs/Web/JavaScript/Guide/Regular_expressions#escaping | MDN} describes.
 */
const escapeRegExp = (text: string) =>
    text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Redact the given URLs, as {@link redactUrl} does, wherever a text quotes
 * them, in a single pass. Any other URL in the text is kept, and so is a given
 * URL with nothing to hide.
 * @param text text that may quote the URLs, such as an error message
 * @param urls URLs to redact, such as the RPC URLs the user gave
 * @returns the text with each of the URLs redacted
 */
export const redactKnownUrls = (
    text: string,
    urls: readonly string[],
): string => {
    const replacements = new Map(urls.flatMap(quotedForms));
    if (replacements.size === 0) {
        return text;
    }
    // the longest first, so a URL is never left partly replaced
    const pattern = new RegExp(
        [...replacements.keys()]
            .sort((a, b) => b.length - a.length)
            .map(escapeRegExp)
            .join("|"),
        "g",
    );
    return text.replace(pattern, (form) => replacements.get(form) ?? form);
};

/**
 * The RPC URLs given on a command line, as `--rpc-url <url>`,
 * `--rpc-url=<url>` and the same for `--fork-url`.
 * @param argv command line arguments
 * @returns the URLs, in the order given
 */
export const urlOptionValues = (argv: readonly string[]): string[] =>
    argv.flatMap((arg, index) =>
        URL_OPTIONS.flatMap((option) => {
            if (arg === option) {
                const value = argv[index + 1];
                return value === undefined ? [] : [value];
            }
            return arg.startsWith(`${option}=`)
                ? [arg.slice(option.length + 1)]
                : [];
        }),
    );

/**
 * Describe a failed request to an RPC URL without quoting it: the error's
 * short message, which has no URL, and the HTTP status, which tells a rejected
 * key (401, 403) from an exhausted quota (429).
 * @param error error of the request
 * @param url URL the request went to
 * @returns the reason, safe to show
 */
export const describeRpcFailure = (error: unknown, url: string): string => {
    if (!(error instanceof BaseError)) {
        const message = error instanceof Error ? error.message : String(error);
        return redactKnownUrls(message, [url]);
    }
    const withStatus = error.walk(
        (cause) => typeof (cause as { status?: unknown }).status === "number",
    ) as { status: number } | null;
    const status = withStatus ? ` (HTTP ${withStatus.status})` : "";
    return `${redactKnownUrls(error.shortMessage, [url])}${status}`;
};
