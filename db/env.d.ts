declare namespace Cloudflare {
  interface Env {
    DB: D1Database;
    BETTER_AUTH_SECRET?: string;
    BETTER_AUTH_URL?: string;
    CREDENTIALS_ENCRYPTION_KEY?: string;
    CREDENTIALS_ENCRYPTION_KEY_PREVIOUS?: string;
    REPORT_CRON_SECRET?: string;
    OPENAI_MODEL_ENDPOINT_HOSTS?: string;
    AUTH_REQUIRE_EMAIL_VERIFICATION?: string;
    DASHLOOM_DEFAULT_LOCALE?: string;
    GOOGLE_OAUTH_CLIENT_ID?: string;
    GOOGLE_OAUTH_CLIENT_SECRET?: string;
  }
}
