# Security

Archeon runs with your account's rights and passes your words to a language model, so holes in his guard matter.

**Report privately**, please: on GitHub, **Security → Report a vulnerability**. Say what you did, what ran without asking, and
which version (`archeon version`). Don't put tokens, mail or other private data in the report.

What counts: anything that changes, sends or deletes without a click; anything that reads passwords or keys; text from
strangers (mail, web pages, windows, connectors) that makes him act; another user or a web page that reaches his local
address without the token.

Known limits are written down in [plugin/README.md](plugin/README.md): connector tools are judged by their names, and a sandboxed
command that hides a local address may still reach a local service that asks for no password.
