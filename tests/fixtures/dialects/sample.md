# Dialect sample

A paragraph with a bare URL https://example.com and inline $x^2$ math.

| Region | Revenue |
| --- | --- |
| East | 120 |

- item one
- item two
  - nested item

- [ ] task open
- [x] task done

A [[wiki-link]] and a [[doc#Heading|named link]].

Text with a footnote.[^n]

[^n]: The footnote text.

> [!note] Callout title
> Callout body.

![Diagram](diagram.svg){#fig:d caption="A diagram"}

$$
y = mx + b
$$ {#eq:line caption="A line"}

```calc
revenue = 100
cost = 40
```

Margin: {{=revenue - cost}} for {{client}}.

See {@eq:line} and cite [@doe2024].

```bibtex
@article{doe2024, title={A Study}, author={Doe, Jane}, year={2024}}
```

[BIBLIOGRAPHY]

```glossary
ARR: Annual recurring revenue.
```

[GLOSSARY]

[TOC]

[INDEX]

{{page-break}}

```ai-source
provider: OpenAI
model: GPT
date: 2026-01-01
```

```layout
columns = 2
```

!include included.md

| Metric | Value |
| --- | ---: |
| Total | =SUM(1,2) |
