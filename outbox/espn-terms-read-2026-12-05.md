# ESPN terms read, 2026-12-05

Rule 45 binds this document: it makes **no legal assessment** and certifies nothing. The pages' words are quoted so that a human can judge them. Rule 73: every claim carries its URL, tool and date. Rule 91: the coverage is stated below. Written because the owner replied "C" on 2026-12-05 to `outbox/espn-rule45-decision-page-2026-12-05.md`, and that page named this read as the step the reply unblocks (Rule 45.3(a): the terms read and quoted with a date).

## What was read, and how

| page | URL | tool | result | read |
|---|---|---|---|---|
| Disney Terms of Use, United States, "Last Updated: May 24, 2024" | https://disneytermsofuse.com/english/ | `mcp__Exa__web_fetch_exa`, 52,339 characters returned for this and the next page together, no truncation noted | all nine sections returned. Sections 2 and 3 were read in full for this document; Sections 1 and 4 to 9 were searched, not read line by line (below) | 2026-12-05 |
| ESPN robots.txt | https://www.espn.com/robots.txt | same | 147 lines, read to the last line | 2026-12-05 |

**What the search of the unread sections found** (case-insensitive, over the whole terms text): `ESPN` occurs once, in the preamble quoted below; `scor` and `sports` occur 0 times; `automated` occurs twice, in 2.B(x) and in 3.I (which is about automated gameplay); `robot` twice (2.B(x) and its robots.txt carve-out); `data mining` and `scraping` once each, in 2.B(x). The text of Sections 1, 4, 5, 6, 7, 8 and 9 was not read beyond that, and a clause that does not use those words would not have been found.

**Not read (and why):**
- `https://disneytermsofuse.com/` (the landing page) returned only its heading; the English text above is the page it links to.
- `https://www.espn.com/espn/news/story?page=termsofuse`: `CRAWL_NOT_FOUND`. No ESPN-specific supplemental terms page was found, and none was read.
- `https://developer.espn.com/`: `CRAWL_EMPTY_CONTENT`. Nothing was read there.
- `https://site.api.espn.com/robots.txt`: `CRAWL_HTTP_403` to the fetcher. Whether the API host publishes its own rules is not known from this read.
- The terms of `sports.core.api.espn.com`, and any agreement the owner or a vendor may hold with ESPN: not searched for beyond the above.
- The sandbox cannot reach espn.com directly; the pages came through the Exa fetcher, which is a third party's crawl of them.

## Disney Terms of Use, "Last Updated: May 24, 2024": the sections that bear on this question (verbatim)

The preamble: "Disney DTC LLC and/or its affiliates and subsidiaries (collectively, “Disney” “we” or “us”) are pleased to provide to you certain websites, software, applications, content, products, and services in any media format or channel, now known or hereafter devised (“Disney Products” and “Products”), which may be branded Disney, ABC, ESPN, Marvel, Pixar, Lucasfilm, FX, Searchlight Pictures, 20th Century Studios, National Geographic, or another brand owned or licensed by Disney. References to Disney Products also include any elements of the Disney Products."

**2.A.** "we grant you a limited, non-exclusive, non-sublicensable, non-transferable license to access and use in the United States such software, content, virtual item or other material for your personal, noncommercial use only ... with no right to reproduce, distribute, communicate to the public, make available to the public, or transform any Disney Product, including in connection with any use, creation, development, modification, prompting, fine-tuning, training, testing, benchmarking or validation of any artificial intelligence or machine learning tool, model, system, algorithm, product or other technology (“AI Tool”) ..."

**2.B** "Restrictions on Your Use of Disney’s Products. You agree that you will not nor permit another person to do any of the following without our express written permission, and that these restrictions are a condition to your license:" including
- (viii) "use the Disney Products for any commercial or business-related use or build a business utilizing the Disney Products, or engage in any activity to enable third parties to engage in any of the foregoing activities, in each case whether or not for profit;"
- (x) "access, monitor, copy or extract the Disney Products using a robot, spider, script, or other automated means, including, for the avoidance of doubt, for the purposes of creating or developing any AI Tool, data mining or web scraping or otherwise compiling, building, creating or contributing to any collection of data, data set or database (other than for a public search engine’s use of spiders for creating search indices to the extent not disallowed by Disney, including through the applicable robots.txt files or NOINDEX or NOFOLLOW meta-tags);"
- (xi) "damage, disable, overburden or impair the Disney Products;"

**3.G.** "You understand that the Disney Products are for your personal, noncommercial use and are intended for informational and entertainment purposes only".

**3.H.** "Commercial, Marketing, or Branding Use Prohibited. Except as expressly licensed, we do not allow uses of the Disney Products, or other Disney intellectual property, that are commercial or business-related, including uses in marketing or branding, or that advertise or offer to sell or promote products or services (whether or not for profit), or that solicit others (including solicitations for contributions or donations)."

## ESPN's robots.txt (`www.espn.com`)

11 `User-agent` groups: 10 named crawlers (`claritybot`, `GPTBot`, `Google-Extended`, `CCBot`, `ChatGPT-User`, `anthropic-ai`, `Omgilibot`, `Omgili`, `FacebookBot`, `Bytespider`), each `Disallow: /`, and `*`, which carries path rules (for example `*/boxscore?`, `/football/matchstats`, `/soccer/lineups`). A search of its lines for `api` finds one: `Allow: /.well-known/amphtml/apikey.pub`. It names no `site.api` or `sports.core.api` path; those are other hosts, and their own robots.txt was not read.

## What this does not settle

1. **Whether `site.api.espn.com` and `sports.core.api.espn.com` are "Disney Products" in the sense of the preamble.** The pages read do not name those hosts or any API. I do not say they are, or are not.
2. **Whether the use in the census (a relay cache, a runner mirror, an R2 schedule file, client reads, fantasy routes) falls under 2.B(viii), 2.B(x) or 3.H.** The words are above; reading them against each use is a human's, under Rule 45.
3. **Whether this text is the current one.** It says "Last Updated: May 24, 2024". The 2026-05-29 matrix row says the terms were "checked live 2026-05-29"; nothing here shows what that check read, so I cannot say whether the text changed between them. If it is the same text, it predates the matrix check by two years and five days.
4. **Any written permission.** 2.B opens "without our express written permission". Whether any exists was not looked for here, and the owner may know.
5. **Secondary sources are not ESPN's words.** A search the same day (query on the unofficial API and its terms) returned third-party pages saying ESPN ran a developer programme in 2012 and no longer does, and one quoting the 2012 programme's terms ("All for-profit Apps must be pre-approved in writing by ESPN"). I did not fetch ESPN's own page for either claim (`developer.espn.com` returned empty), so neither is a finding of this document.

## For the ADR draft

`outbox/adr-draft-espn-kept-with-flag-2026-12-05.md` quotes 2.B(viii), 2.B(x) and 3.H from here and cites this document for the rest.
