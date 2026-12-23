# rainmeter-mcp

Lets an AI app such as Claude make and control [Rainmeter](https://www.rainmeter.net) desktop widgets on Windows. You say "make me a clock with CPU usage under it". It writes the widget, shows it, reads any errors, and fixes them.

It runs only on your PC. It has no server of its own and sends nothing anywhere itself. Your AI app does see the widgets and log lines it reads.

## Asking before anything risky

A Rainmeter widget is not just a picture. It can start programs, run scripts and contact websites. So before a widget is opened, or an open one is changed, the server reads its code:

- **It only draws** (clock, CPU, memory, buttons that show and hide things): it opens straight away.
- **It does more, or the check is not sure:** you are asked first, with a list of what it can do. The AI cannot answer for you, and your answer counts only for that exact code.
- **Your app cannot show the question:** the widget is not opened. You can still load it yourself in Rainmeter.

Limits you should know:

- The check lowers the risk. It is not a guarantee. Only allow widgets you trust.
- It covers what goes through this server. It does not watch Rainmeter itself, or other tools your AI app has.
- Lua scripts and add-ons are reported, not read.

## Tools

| Tool | What it does |
| --- | --- |
| `list_widgets` | Shows whether Rainmeter is ready, and which widgets are installed and open |
| `read_widget` | Shows a widget's code and what the check found |
| `create_widget` | Saves a new widget. Never replaces an existing one |
| `edit_widget` | Changes one piece of the code and keeps the old version |
| `undo_edit` | Puts the old version back |
| `show_widget` | Opens or refreshes a widget and returns any errors |
| `close_widget` | Closes a widget. The files stay |
| `read_log` | Shows Rainmeter's recent errors |

There is no delete tool, on purpose.

## Setup

You need Windows, [Rainmeter](https://www.rainmeter.net) and Node.js 22 or newer.

1. Start Rainmeter. Turn on its log file so errors can be read (Rainmeter's Debug window).
2. Connect your app:

**Claude Code**

```
claude mcp add rainmeter -- cmd /c npx -y rainmeter-mcp
```

**Claude Desktop** (Settings > Developer > Edit Config), and other apps that use the same format

```json
{
  "mcpServers": {
    "rainmeter": { "command": "cmd", "args": ["/c", "npx", "-y", "rainmeter-mcp"] }
  }
}
```

3. Say: "make me a clock widget and show it".

If Rainmeter is in an unusual place, set `RAINMETER_EXE`, `RAINMETER_SETTINGS` or `RAINMETER_SKINS`.

## Build and test it yourself

```
git clone https://github.com/RehanAli21/rainmeter-mcp.git
cd rainmeter-mcp
npm install
npm test
```

The tests start the real server and talk to it with a real MCP client, using a stand-in for Rainmeter. They also try to get past the safety check: programs hidden in variables and included files, commands from websites, files swapped while you read the question, and names that point outside the widget folder.

## Help out

Bug reports, ideas and code are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md). If you find a way past the safety check, please [report it privately](SECURITY.md), not in an issue.

## Code

| File | Job |
| --- | --- |
| `src/ini.ts` | Reads and writes Rainmeter files |
| `src/safety.ts` | Works out what a widget can do |
| `src/rainmeter.ts` | Finds Rainmeter and sends it commands |
| `src/widgets.ts` | Finds, saves and restores widgets |
| `src/server.ts` | The tools, and asking you for approval |
