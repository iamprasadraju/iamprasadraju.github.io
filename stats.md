---
layout: page
title: stats
permalink: /stats/
layout_class: stats-page
description: "handwritten code only. what i wrote on github."
---

{% assign stats = site.data.stats %}
{% assign stats_meta = stats.meta %}
{% assign stats_12m = stats.windows["12m"] %}
{% assign total_changed = stats_12m.summary.additions | plus: stats_12m.summary.deletions %}
{% assign deleted_pct = 0 %}
{% if total_changed > 0 %}
  {% assign deleted_pct = stats_12m.summary.deletions | times: 100.0 | divided_by: total_changed | round: 1 %}
{% endif %}
{% assign active_pct = 0 %}
{% if stats_12m.summary.total_days > 0 %}
  {% assign active_pct = stats_12m.summary.active_days | times: 100.0 | divided_by: stats_12m.summary.total_days | round: 1 %}
{% endif %}

<div class="stats-page-inner">
  <p class="stats-intro">
    handwritten code only. what i actually wrote. no docs, no config, no fluff. private work is one anonymous bucket.
  </p>

  <section class="stats-hero" aria-label="Range controls">
    <div class="stats-window">
      <span class="stats-window-kicker">window</span>
      <p class="stats-window-line">
        <span class="stats-window-dates" data-stat="window-dates">{{ stats_12m.start }} – {{ stats_12m.end }}</span>
        <span class="stats-window-sep" aria-hidden="true">·</span>
        <span class="stats-window-note" data-stat="window-note" aria-live="polite">last 12 months · {{ stats_meta.repositories_analyzed }} repos</span>
      </p>
    </div>

    <div class="stats-range-tabs" role="tablist" aria-label="Stats time range">
      <button type="button" class="stats-range-tab" id="range-tab-7d" role="tab" aria-selected="false" aria-controls="stats-panels" tabindex="-1" data-range="7d">7d</button>
      <button type="button" class="stats-range-tab" id="range-tab-30d" role="tab" aria-selected="false" aria-controls="stats-panels" tabindex="-1" data-range="30d">30d</button>
      <button type="button" class="stats-range-tab" id="range-tab-12m" role="tab" aria-selected="true" aria-controls="stats-panels" tabindex="0" data-range="12m">12m</button>
    </div>
  </section>

  <noscript>
    <p class="stats-noscript">charts need javascript. numbers still render below.</p>
  </noscript>

  <section class="stats-kpis" aria-label="Headline metrics for the selected range">
    <div class="stats-kpi">
      <span class="stats-kpi-label">lines added</span>
      <span class="stats-kpi-value" data-kpi="added">{{ stats_12m.summary.additions }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="added">{{ stats_12m.summary.commits }} commits</span>
    </div>
    <div class="stats-kpi">
      <span class="stats-kpi-label">lines deleted</span>
      <span class="stats-kpi-value" data-kpi="deleted">{{ stats_12m.summary.deletions }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="deleted">{{ deleted_pct }}% of changed lines</span>
    </div>
    <div class="stats-kpi stats-kpi--net">
      <span class="stats-kpi-label">net</span>
      <span class="stats-kpi-value" data-kpi="net">{% if stats_12m.summary.net > 0 %}+{% endif %}{{ stats_12m.summary.net }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="net">median commit {{ stats_12m.summary.median_commit_size }} lines</span>
    </div>
    <div class="stats-kpi">
      <span class="stats-kpi-label">commits</span>
      <span class="stats-kpi-value" data-kpi="commits">{{ stats_12m.summary.commits }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="commits">{{ stats_12m.summary.avg_commits_per_week }} / week</span>
    </div>
    <div class="stats-kpi">
      <span class="stats-kpi-label">active days</span>
      <span class="stats-kpi-value" data-kpi="active-days">{{ stats_12m.summary.active_days }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="active-days">{{ active_pct }}% of {{ stats_12m.summary.total_days }} days</span>
    </div>
    <div class="stats-kpi">
      <span class="stats-kpi-label">longest streak</span>
      <span class="stats-kpi-value" data-kpi="streak">{{ stats_12m.summary.longest_streak }}</span>
      <span class="stats-kpi-detail" data-kpi-detail="streak">current streak {{ stats_12m.summary.current_streak }}</span>
    </div>
  </section>

  <p class="stats-sr-only" aria-live="polite" data-stat="range-status"></p>

  <div id="stats-panels" class="stats-panels" role="tabpanel" aria-labelledby="range-tab-12m">
    <section class="stats-section" aria-labelledby="stats-velocity-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">01 / velocity</span>
        <span class="stats-rule"></span>
        <span class="stats-section-range" data-stat="section-range">12m</span>
      </div>
      <h2 class="stats-section-title" id="stats-velocity-heading">velocity</h2>
      <p class="stats-section-lede">lines in and out.</p>

      <div class="stats-grid stats-grid--two">
        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">lines changed</h3>
            <div class="stats-legend" aria-hidden="true">
              <span class="stats-legend-item"><span class="stats-swatch stats-swatch--added"></span>added</span>
              <span class="stats-legend-item"><span class="stats-swatch stats-swatch--deleted"></span>deleted</span>
              <span class="stats-legend-item"><span class="stats-swatch stats-swatch--line-net"></span>7d net avg</span>
            </div>
          </figcaption>
          <div class="stats-chart" id="chart-velocity" role="img" aria-label="Lines added and deleted per bucket with a 7-day average net line"></div>
          <p class="stats-caption">blue = added. orange = deleted. green = 7d net average.</p>
        </figure>

        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">cumulative net</h3>
          </figcaption>
          <div class="stats-chart" id="chart-cumulative" role="img" aria-label="Cumulative net handwritten lines over the selected window"></div>
          <p class="stats-caption">net handwritten lines since the start of the window.</p>
        </figure>
      </div>
    </section>

    <section class="stats-section" aria-labelledby="stats-rhythm-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">02 / rhythm</span>
        <span class="stats-rule"></span>
        <span class="stats-section-range" data-stat="section-range">12m</span>
      </div>
      <h2 class="stats-section-title" id="stats-rhythm-heading">rhythm</h2>
      <p class="stats-section-lede">commit size. coding hours.</p>

      <div class="stats-grid stats-grid--two">
        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">commit size</h3>
          </figcaption>
          <div class="stats-chart" id="chart-commit-size" role="img" aria-label="Boxplots of handwritten lines changed per commit across time buckets"></div>
          <p class="stats-caption">log scale. box = middle 50%. line = median. dots = outliers.</p>
        </figure>

        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">coding hours</h3>
          </figcaption>
          <div class="stats-chart" id="chart-coding-hours" role="img" aria-label="Heatmap of commits by weekday and local hour"></div>
          <p class="stats-caption">commits by weekday and hour ({{ stats_meta.timezone }}).</p>
        </figure>
      </div>
    </section>

    <section class="stats-section" aria-labelledby="stats-language-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">03 / languages</span>
        <span class="stats-rule"></span>
        <span class="stats-section-range" data-stat="section-range">12m</span>
      </div>
      <h2 class="stats-section-title" id="stats-language-heading">languages</h2>
      <p class="stats-section-lede">file extensions, not github labels.</p>

      <figure class="stats-card">
        <figcaption class="stats-card-head">
          <h3 class="stats-card-title">lines by language</h3>
          <div class="stats-legend" aria-hidden="true">
            <span class="stats-legend-item"><span class="stats-swatch stats-swatch--added"></span>added</span>
            <span class="stats-legend-item"><span class="stats-swatch stats-swatch--deleted"></span>deleted</span>
          </div>
        </figcaption>
        <div class="stats-chart" id="chart-languages" role="img" aria-label="Diverging horizontal bar chart of added and deleted handwritten lines by programming language"></div>
        <p class="stats-caption">handwritten code only. top languages, rest as other.</p>
      </figure>
    </section>

    <section class="stats-section" aria-labelledby="stats-focus-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">04 / focus</span>
        <span class="stats-rule"></span>
        <span class="stats-section-range" data-stat="section-range">12m</span>
      </div>
      <h2 class="stats-section-title" id="stats-focus-heading">focus</h2>
      <p class="stats-section-lede">where the lines go.</p>

      <div class="stats-stack">
        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">added lines over time</h3>
          </figcaption>
          <div class="stats-chart" id="chart-focus-timeline" role="img" aria-label="Stacked area chart of added handwritten lines by repository over time"></div>
          <p class="stats-caption">stacked added lines by repo. private repos grouped, no names.</p>
        </figure>

        <figure class="stats-card">
          <figcaption class="stats-card-head">
            <h3 class="stats-card-title">repos by added lines</h3>
          </figcaption>
          <div class="stats-chart" id="chart-repos" role="img" aria-label="Horizontal bar chart ranking repositories by added handwritten lines"></div>
          <p class="stats-caption">added handwritten lines. public bars open github.</p>
        </figure>
      </div>
    </section>

    <section class="stats-section" aria-labelledby="stats-consistency-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">05 / consistency</span>
        <span class="stats-rule"></span>
        <span class="stats-section-range" data-stat="section-range">12m</span>
      </div>
      <h2 class="stats-section-title" id="stats-consistency-heading">consistency</h2>
      <p class="stats-section-lede">days with commits.</p>

      <figure class="stats-card">
        <figcaption class="stats-card-head">
          <h3 class="stats-card-title">active days</h3>
        </figcaption>
        <div class="stats-mini-grid">
          <div class="stats-mini">
            <span class="stats-mini-label">active %</span>
            <span class="stats-mini-value" data-stat="active-rate">{{ active_pct }}%</span>
          </div>
          <div class="stats-mini">
            <span class="stats-mini-label">streak now</span>
            <span class="stats-mini-value" data-stat="current-streak">{{ stats_12m.summary.current_streak }} days</span>
          </div>
          <div class="stats-mini">
            <span class="stats-mini-label">longest streak</span>
            <span class="stats-mini-value" data-stat="longest-streak">{{ stats_12m.summary.longest_streak }} days</span>
          </div>
          <div class="stats-mini">
            <span class="stats-mini-label">commits / week</span>
            <span class="stats-mini-value" data-stat="commits-week">{{ stats_12m.summary.avg_commits_per_week }}</span>
          </div>
        </div>
        <div class="stats-chart" id="chart-consistency" role="img" aria-label="Bars showing active days versus total days in each time bucket"></div>
        <p class="stats-caption">blue = active days. gray = total days.</p>
      </figure>
    </section>

    <section class="stats-section stats-method" aria-labelledby="stats-method-heading">
      <div class="stats-section-head">
        <span class="stats-eyebrow">06 / method</span>
        <span class="stats-rule"></span>
      </div>
      <h2 class="stats-section-title" id="stats-method-heading">what counts</h2>
      <div class="stats-method-grid">
        <div>
          <h3>handwritten code</h3>
          <p>handwritten code only. no docs, notebooks, config, lockfiles, generated code, vendored code, or merge commits. lines come from git diff.</p>
        </div>
        <div>
          <h3>scope</h3>
          <p>forks are out. excluded: {{ stats_meta.excluded_repos | join: ", " }}. private repos are one anonymous bucket. times are {{ stats_meta.timezone }}. rebuilt daily.</p>
        </div>
      </div>
      <p class="stats-footnote">
        snapshot <time datetime="{{ stats_meta.generated_at }}" data-stat="generated">{{ stats_meta.generated_at }}</time> · {{ stats_meta.repositories_analyzed }} repos · v{{ stats_meta.schema }} · <a href="https://github.com/iamprasadraju" target="_blank" rel="noopener noreferrer">github</a>
      </p>
    </section>
  </div>
</div>

<script id="stats-data" type="application/json">{{ stats | jsonify }}</script>
<script src="https://cdn.jsdelivr.net/npm/vega@6.4.3/build/vega.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/vega-lite@6.5.0/build/vega-lite.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/vega-embed@8.0.0/build/vega-embed.min.js" defer></script>
<script src="{{ '/assets/js/stats.js' | relative_url }}" defer></script>
