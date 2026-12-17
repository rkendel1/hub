# Hub's configuration on AppBoundry

On a FeltKit server, Hub reads its configuration from environment variables. On AppBoundry, nothing reads the
environment: each variable has an owner and a contract. This table maps every variable Hub reads (taken from the code
and from the built artifact's manifest: 17 declared settings and 12 declared network destinations) to that contract.

There are five kinds:

- **setting**: settings@1. The application reads it with `setting(name)`. The hosting operator sets it in the
  application's configuration in the portal. The agent writes it to a read-only file the runtime is pointed at. It is
  never a secret: the portal and the runtime both refuse a name that looks like one (`SETTING_SECRET_REFUSED`).
- **grant**: network@1. The operator grants a declared destination's origin (and path prefix). The application
  names a destination and a path, never a URL.
- **credential by reference**: a secret file the host holds (`credentialRef` on a network grant, or the
  AuthBoundry check credential). The portal and the application never see its value.
- **AuthBoundry**: identity, OAuth clients and connections, and decisions belong to AuthBoundry. Hub holds none
  of them.
- **not on AppBoundry**: a FeltKit-server feature the artifact does not carry (listed in the manifest's `omitted`),
  or server-only code that `#agent` / `#pages` replaces in the artifact.

| Variable(s) | Kind on AppBoundry | Contract |
|---|---|---|
| `WORKPLACE_ORIGIN` | setting | canvas, meetings and mywork navigation link to Workplace; malformed or absent means no link |
| `SSO_NAME`, `SSO_ISSUER`, `SSO_CLIENT_ID` | setting | read for display only; sign-in on AppBoundry is AuthBoundry's |
| `FELTKIT_PUBLIC_URL`, `EVE_APP_URL` | setting | links Hub writes into messages |
| `MULTIPLAYER_URL`, `MULTIPLAYER_INSTANCE`, `COLLAB_SPACE_ICE_SERVERS`, `COLLAB_SPACE_SLACK_CHANNELS`, `COLLAB_SPACE_JIRA_PROJECTS` | setting | workspace behaviour |
| `JIRA_AUTH_SCHEME`, `OPENAISEARCH_MODEL`, `PERSONALOS_MODEL_REF`, `PERSONALOS_AGENT_POLL_MS`, `X_REPLY_RETRY_MS` | setting | integration and agent tuning |
| `JIRA_BASE_URL`, `SLACK_API_URL`, `TURN_API_URL`, `WEBSEARCH_URL`, `OPENAISEARCH_URL`, `PERSONALOS_URL`, `RESOLVER_URL` (identity, identitylinks), `GMAIL_API_URL`, `GCAL_API_URL`, `X_API_URL` | grant | the origin and path prefix of the destination of the same name |
| `FELTKIT_CREDENTIAL_{SLACK,JIRA,TURN,EVE,PERSONALOS_BRIDGE,RESOLVER_RESOLVE,RESOLVER_LINK,WEBSEARCH,OPENAISEARCH}` | credential by reference | `credentialRef` on that destination's grant; the host adds the header only for that destination's origin |
| `GOOGLE_CLIENT_ID`, `GOOGLE_{AUTHORIZE,TOKEN,REVOKE}_URL`, `FELTKIT_CREDENTIAL_GOOGLE_CLIENT_SECRET`, `X_CLIENT_ID`, `X_{AUTHORIZE,TOKEN,REVOKE}_URL`, `FELTKIT_CREDENTIAL_X_CLIENT_SECRET`, `FELTKIT_CREDENTIAL_X` | AuthBoundry | the `mail`, `calendar` and `x` destinations declare AuthBoundry connections; AuthBoundry holds the OAuth client and each person's grant and releases one access token per request |
| `AUTHBOUNDRY_URL`, `FELTKIT_CREDENTIAL_AUTHBOUNDRY_CHECK` | AuthBoundry + credential by reference | the application's AuthBoundry binding in the portal: its URL and the check credential's reference |
| `FELTKIT_CREDENTIAL_SSO_CLIENT_SECRET` | not on AppBoundry | people sign in through AuthBoundry; Hub's own OIDC client is not used |
| `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `AI_GATEWAY_API_KEY` (`credential-ref:openai`, `anthropic`, `ai-gateway`) | not in the application | model@1: the host binds the model and holds its key; `ctx.model` never sees it |
| `FELTKIT_CREDENTIAL_SURFACE_SIGNING`, `FELTKIT_CREDENTIAL_MPHOOK`, `FELTKIT_CREDENTIAL_PERSONALOS_EVENTS` | not on AppBoundry | webhook delivery and inbound webhooks are not served by an artifact |
| `PERSONALOS_AGENT_URL`, `PERSONALOS_AGENT_IDENTITY_KEY`, `PERSONALOS_AGENT_IDENTITY_ISSUER` | not on AppBoundry | `_agent.ts` is server-only; in the artifact `#agent` is `_agent_artifact.ts` and the connected agent is inactive |
| `PERSONALOS_PAGE_READER_ALLOW_HOSTS`, `NODE_ENV` | not on AppBoundry | `_pages.ts` is server-only; in the artifact `#pages` reads nothing. AppBoundry's `origins: "granted"` destination is the platform contract for an operator-approved list of origins, but FeltKit does not expose it yet |
| `REQUIRE_REAL_AUTHBOUNDRY`, `AUTHBOUNDRY_CLI_PATH`, `MP_TARGET`, `PERSONALOS_TEST_MODEL`, `RESOLVER_API_KEY` | tests only | not read by the application |

## Building and signing in

`npx feltkit build --target appboundry`, or `npx feltkit deploy --target appboundry`, builds Hub without built-in
accounts, which an AppBoundry host does not serve. Every other build keeps them. `feltkit/_target.ts` decides, from
`--target` or the remembered deploy target, for both the backend and the frontend.

On managed AppBoundry, signed-out people get a **Sign in** link to `/_appboundry/auth/sign-in`. On
`appboundry-self-hosted` they get the form for an operator-issued session. To let people in on managed AppBoundry:

1. Bind the application to its AuthBoundry, with `signInRedirectUri` set to
   `https://<the app's host>/_appboundry/auth/callback`.
2. Give each person a role. AuthBoundry says who a person is; their roles come from this installation's user record
   **with the same id as their AuthBoundry principal**. A person who signs in without one has no roles and can do
   nothing: `appboundry admin users add <AuthBoundry principal id> --role member` (add `--role admin` for operators).

Hidden in an artifact, because it does not serve them: e-mailed invitations, password and account settings, connected
surfaces (inbound webhooks), API key instructions, and recurring schedules (the Meetings sweep is run by hand). Daily
check-ins and weekly reviews stay: they are delayed jobs, which the host runs.

## What a change does

- **A setting.** Changing it is a new configuration revision. The agent restarts the runtime with the new file.
  Sessions are not part of the configuration: a person's session is AuthBoundry's, and the runtime keeps its own
  records of sessions in its durable state, so a restart is not expected to sign anyone out. No end-to-end test
  restarts Hub's runtime with people signed in yet, so treat this as expected, not proven.
- **A grant.** Granting, narrowing or revoking it changes the network revision. Revoking (or removing one origin
  from an `origins` list) aborts that destination's calls in flight. Nothing else is restarted.
- **The AuthBoundry binding.** Unbinding it removes sign-in and every connection destination from the next intent.
- **What a deployment token can do.** A deployment token uploads and deploys artifacts. It can read the application's
  configuration and its network grants, so a deploy can report what still waits for the operator. It cannot change
  either one, and it can neither read nor change the AuthBoundry binding. All of those need the operator.
