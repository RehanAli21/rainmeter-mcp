# Contributing

Bug reports, ideas, documentation fixes and code are all welcome.

**Found a way past the safety check?** Do not open an issue. See [SECURITY.md](SECURITY.md).

## Before you write code

For a small fix, open a pull request. For anything bigger, such as a new tool, open an issue first so we can agree on it before you spend time.

## Set up

You need Node.js 22 or newer. The tests use a stand-in for Rainmeter, so they also run on macOS and Linux. To try the server for real you need Windows and [Rainmeter](https://www.rainmeter.net).

1. Fork the repository, then clone your fork.
2. Run `npm install`.
3. Run `npm test`. It builds the code and runs every test.

To try your copy in Claude Code, use the full path to the built file:

```
claude mcp add rainmeter-dev -- node C:\path\to\rainmeter-mcp\dist\index.js
```

The README lists [what each file does](README.md#code).

## Rules for the code

- **When the safety check is not sure, it asks the user.** A change may make it ask more often. A change that makes it ask less often needs a clear reason and tests that try to get past it.
- **The AI can never approve for the user.** If the app cannot show the question, the widget is not opened.
- **Nothing is deleted.** There is no delete tool, and an edit keeps the old version.
- **The server contacts nothing itself.**
- **New packages need a good reason.** Each one is more code that runs on people's PCs.

## Send a pull request

1. Work on a branch in your fork.
2. Add a test for any change in behaviour. Safety tests are in `tests/safety.test.mjs`, the rest in `tests/server.test.mjs`.
3. Open the pull request and fill in the template.

GitHub runs the tests on Windows, and they must pass before a merge. They wait until a maintainer has looked at the change and started them, so do not worry if nothing happens at first. A maintainer reads every change before it is merged.

You may use AI tools to write code. Read and test it yourself first, because you are the one answering questions about it.

Your contribution is shared under the project's [MIT license](LICENSE). Please follow the [code of conduct](CODE_OF_CONDUCT.md).
