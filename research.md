---
layout: page
title: Research
permalink: /research/
description: "Papers, notes, and experiments from my independent AI research."
---

{% assign sorted_research = site.research | sort: "date" | reverse %}

{% if sorted_research.size > 0 %}
<ul class="posts">
  {% for paper in sorted_research %}
  {% assign summary = paper.description | default: paper.excerpt | strip_html | strip %}
  <li>
    {% if paper.date %}<span class="post-date">{{ paper.date | date: "%b %-d, %Y" }}</span>{% endif %}
    <a class="post-link" href="{{ paper.url | relative_url }}">{{ paper.title | escape }}</a>
    {% if summary != "" and summary != paper.title %}
    <br>
    <span class="post-description">{{ summary }}</span>
    {% endif %}
  </li>
  {% endfor %}
</ul>
{% else %}
<p class="index-empty" style="margin-top: 32px; text-align: center; opacity: 0.5; font-size: 14px;">No research papers published yet.</p>
{% endif %}
