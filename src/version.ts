/** The production API, used unless `baseUrl` overrides it. */
export const DEFAULT_BASE_URL = "https://api.smitebrain.com";

/** This package's version. A test keeps it equal to the one in `package.json`. */
export const VERSION = "0.1.0";

/**
 * The `User-Agent` sent with every request: this package's name, version and
 * repository, so the API operators can identify the client. `userAgentSuffix`
 * appends an application's own name.
 */
export const DEFAULT_USER_AGENT = `smitebrain-api/${VERSION} (+https://github.com/Dat-Boi-Joe/smitebrain-api-ts)`;
