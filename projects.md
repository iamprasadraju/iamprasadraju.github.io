---
layout: page
title: Projects
permalink: /projects/
layout_class: index-page
description: "Open-source projects by Prasad Raju G — machine learning frameworks, developer tools, algorithms libraries, and creative coding experiments."
---

{% assign projects_sorted = site.projects | sort: "date" | reverse %}
{% assign pinned = projects_sorted | where: "pinned", true %}
{% assign regular = projects_sorted | where_exp: "project", "project.pinned != true" %}
{% assign projects_ordered = pinned | concat: regular %}

{% if projects_ordered.size > 0 %}
<section class="index-section project-section">
  <div class="index-section-head">
    <span class="index-eyebrow">Selected Work</span>
    <span class="index-rule"></span>
    <span class="index-count">{{ projects_ordered.size }} {% if projects_ordered.size == 1 %}project{% else %}projects{% endif %}</span>
  </div>

  <ol class="project-list">
    {% for project in projects_ordered %}
    <li>
      <a href="{{ project.url | relative_url }}" class="project-row">
        <span class="project-row-number" aria-hidden="true">{% if forloop.index < 10 %}0{% endif %}{{ forloop.index }}</span>

        <div class="project-row-main">
          <div class="project-row-head">
            <h2 class="project-row-title">{{ project.title | escape }}</h2>
            {% if project.date %}<time class="project-row-year" datetime="{{ project.date | date_to_xmlschema }}">{{ project.date | date: "%Y" }}</time>{% endif %}
          </div>

          {% if project.description %}<p class="project-row-desc">{{ project.description | escape }}</p>{% endif %}
        </div>

        <span class="project-logo{% if project.logo_dark %} has-dark{% endif %}" aria-hidden="true">
          {% if project.logo %}
          <img class="logo-light" src="{{ project.logo | relative_url }}" alt="" loading="lazy">
          {% if project.logo_dark %}
          <img class="logo-dark" src="{{ project.logo_dark | relative_url }}" alt="" loading="lazy">
          {% endif %}
          {% else %}
          <span class="project-monogram">{{ project.title | slice: 0, 2 | upcase }}</span>
          {% endif %}
        </span>

        <span class="project-row-arrow" aria-hidden="true"><svg class="arrow-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M7 17 17 7"></path><path d="M8 7h9v9"></path></svg></span>
      </a>
    </li>
    {% endfor %}
  </ol>
</section>
{% else %}
<p class="index-empty">No projects yet.</p>
{% endif %}
