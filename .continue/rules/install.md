# Todo Continue Rules Install

Copy the `.continue` folder from this package into the root of your project.

Expected result:

```text
your-project/
  .continue/
    rules/
      00-todo-offline-first-core.md
      10-todo-directory-learning.md
      20-todo-implementation-architecture.md
      30-todo-seed-data.md
      40-qwen-3-5-todo-agent.md
      41-gemma-4-todo-agent.md
```

The core Todo rules are always applied. The Qwen and Gemma files are optional model-specific guidance with `alwaysApply: false`; enable the one you want in Continue when using that model, or change it to `alwaysApply: true` if you want it to load every time.

Suggested first Continue prompt after installing:

```text
Use the Todo Continue rules. Inspect this project and implement the offline-first Todo List feature without adding a backend, cloud sync, or login. First summarize the project structure and the files you plan to change.
```
