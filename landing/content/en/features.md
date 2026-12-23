# Investigate an error

An **event** is one occurrence of an error. An **issue** groups related events. Start with the issue to judge impact, then use a specific event to reproduce the failure.

## Triage

Open **Issues** and set the project, environment and time range. Start with `is:unresolved`. Add one condition at a time to see what changes.

| Question | Search |
| --- | --- |
| Which errors reached production? | `is:unresolved environment:production` |
| Which ones affect this release? | `release:shop@1` |
| What needs my attention? | `is:unresolved assigned:me` |

![Issue list with priority, hourly activity, affected users and assignees](screens/queue.webp)

Compare **Users** and **Events**. A retry loop can produce hundreds of events for one person. Missing user identifiers can also make the user count look small. The 24-hour chart shows when activity changed. Use the counts beside it to compare volume.

## Find the failing line

1. Open a row. Check the release and environment of the selected event.
2. In the stack trace, find the first relevant frame in your code. Read the highlighted line and inspect available frame variables.
3. Open breadcrumbs for actions leading up to the exception. Compare another event if the same code fails for different inputs.
4. If the event has a trace ID, follow it to the waterfall. Open related logs to see what the service did around the failure.

![Stack trace highlighting the failing line and its surrounding code](screens/stack.webp)

A new event can arrive while you read. Use **Open new event** when you want to switch. Return to the list to pick up at the same row. The issue counter can exceed the number of saved examples because [sampling and retention](configuration.md) limit full payloads.

## Verify a fix

Assign an owner and record a reproduction case in the comments. Deploy the fix with a new release identifier, then reproduce the original action in the same environment. Check that the release receives traffic before concluding the error has stopped.

Resolve the issue. To catch a recurrence, create a regression rule in the project's alerts, send a test notification and check delivery history.

## Account protection

Enable an authenticator under **Account**. Store the setup key privately. Signing out everywhere ends browser sessions. Review and revoke unused [API tokens](api.md) separately.

## AI Agent

Open **AI Agent** in your project and select an issue. **Investigate** builds a local report without an API key.

1. For **Chat**, click **Sign in with ChatGPT**. Keep Erivo open and enter the device code on OpenAI’s website to connect Codex. Only you can spend your plan’s quota. Signing in replaces the project API key and disables AutoFix until reconfigured. For shared chat, choose an API provider and save a key instead.
2. Ask “What share of errors came from this issue?” The provider receives recent messages and aggregate data about errors, transactions and logs. Keep secrets out of the conversation.
3. For **AutoFix**, enter `owner/repository`, select the organization option if appropriate and click **Connect GitHub**. Approve app creation, installation on the repository and authorization on GitHub. No GitHub secrets are needed in your environment. Review code sharing before enabling patches or draft PRs. ChatGPT supports manual runs only.
