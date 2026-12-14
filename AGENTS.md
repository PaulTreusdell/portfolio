# Coding Style Guidelines

Prioritize human readability, simplicity, maintainability, and correctness over compactness.

## General Rules

- Write straightforward, human-readable code.
- Prefer explicit, step-by-step logic over clever one-liners.
- Use descriptive variable and function names.
- Avoid unnecessary abbreviations.
- Avoid overengineering and unnecessary abstractions.
- Keep functions focused on a single responsibility.
- Add concise comments explaining non-obvious logic.
- Use blank lines to separate logical sections.
- Aim for a maximum line length of 88–100 characters.

## Python

- Avoid assigning multiple unrelated variables on the same line.
- Prefer regular loops over complex or nested comprehensions.
- Prefer explicit if/else statements over lengthy ternary expressions.
- Break long function calls into multiple lines, with one argument per line.
- Use intermediate variables when they improve readability.
- Retain type hints where useful.
- Preserve efficient vectorized Pandas and NumPy operations.

## JavaScript and TypeScript

- Avoid deeply nested ternary expressions.
- Avoid unnecessarily chained array operations.
- Keep React components focused and readable.
- Separate complex business logic from rendering logic.

## Expectations

- Code should be understandable to an intermediate software developer without requiring extensive explanation.
- Do not sacrifice readability merely to reduce line count.
- Do not introduce design patterns unless they provide a concrete benefit.
- Preserve existing functionality when refactoring.
- Review generated code for unnecessary complexity before completing a task.

Prefer boring, predictable, readable code over clever, compressed code.