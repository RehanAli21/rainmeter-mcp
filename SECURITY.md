# Security

## Report a problem privately

Please do not open a public issue. Use [Report a vulnerability](https://github.com/RehanAli21/rainmeter-mcp/security/advisories/new) on GitHub. Only the maintainer can read it.

Say what an attacker could do, and give the widget code or steps that show it. This is a small project run in spare time, so a reply can take some days. Please give time for a fix before you publish anything.

Fixes go into the newest version on npm. Older versions are not updated.

## What counts

- A widget that can start a program, run a script, contact a website or read personal data, and is opened **without** the user being asked.
- A question that leaves out or hides something the widget can do.
- An AI app approving a widget in place of the user.
- A change to the widget between the user's answer and the moment it opens.
- Reading or writing files outside the Rainmeter folders the server is meant to use.

## What does not

- Harm from a widget the user was correctly warned about and allowed.
- Widgets loaded in Rainmeter itself, or by another tool.
- Bugs in Rainmeter or in the AI app. Please report those to their makers.

The safety check lowers the risk. It is not a guarantee, so only allow widgets you trust.
