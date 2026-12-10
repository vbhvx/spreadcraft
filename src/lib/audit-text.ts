/** Plain-words labels for audit actions. Unknown actions fall back to the raw code. */
const WORDS: Record<string, string> = {
  'account.signup': 'Created the account', 'account.signup_oauth': 'Created the account with a provider', 'account.login_oauth': 'Logged in with a provider', 'account.password_change': 'Changed the password',
  'account.password_reset': 'Reset the password', 'account.2fa_enabled': 'Turned on two-factor', 'account.2fa_disabled': 'Turned off two-factor', 'account.deactivate': 'Deactivated the account', 'account.reactivate': 'Reactivated the account',
  'onboarding.finish': 'Finished onboarding', 'api_key.create': 'Created an API key', 'api_key.revoke': 'Revoked an API key', 'api_key.revoke_all': 'Revoked every API key',
  'billing.upgrade': 'Upgraded the plan', 'billing.downgrade': 'Scheduled a downgrade', 'billing.cancel': 'Cancelled at period end', 'billing.resume': 'Resumed the subscription', 'billing.card_add': 'Added a payment card', 'billing.card_remove': 'Removed a payment card',
  'scenario.create': 'Created a scenario', 'scenario.update': 'Edited a scenario', 'scenario.delete': 'Deleted a scenario', 'scenario.fork': 'Forked a scenario', 'scenario.share': 'Shared a scenario by link', 'scenario.unshare': 'Stopped sharing a scenario',
  'strategy.create': 'Created a strategy', 'strategy.version': 'Saved a new strategy version', 'strategy.delete': 'Deleted a strategy',
  'run.create': 'Saved a run', 'run.delete': 'Deleted a run', 'batch.create': 'Ran a batch of seeds', 'sweep.create': 'Ran a parameter sweep',
  'member.add': 'Added a member', 'member.remove': 'Removed a member', 'member.role': 'Changed a member role', 'workspace.create': 'Created a workspace',
}
export const describeAction = (a: string): string => WORDS[a] ?? a
