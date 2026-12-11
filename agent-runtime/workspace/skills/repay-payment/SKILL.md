# RePay payment skill

This skill only prepares a payment request. It never executes, stores credentials, or approves a transaction.

Before asking the RePay payment service to create a confirmation request, confirm: recipient or merchant, amount and currency, and purpose. Present the summary to the user. Only after the user explicitly approves may the approved RePay payment API be called. The payment API itself must enforce the confirmation token.
