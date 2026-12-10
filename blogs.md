---
layout: page
title: Blogs
permalink: /blogs/
layout_class: index-page
description: "Notes and experiments on mathematics, machine learning, and the craft of learning — written to think clearly."
---

{% assign sorted_posts = site.posts | sort: "date" | reverse %}

{% if sorted_posts.size > 0 %}
<ul class="posts">
  {% for post in sorted_posts %}
  {% assign summary = post.description | default: post.excerpt | strip_html | strip %}
  <li>
    <span class="post-date">{{ post.date | date: "%b %-d, %Y" }}</span>
    <a class="post-link" href="{{ post.url | relative_url }}">{{ post.title | escape }}</a>
    {% if summary != "" and summary != post.title %}
    <br>
    <span class="post-description">{{ summary }}</span>
    {% endif %}
  </li>
  {% endfor %}
</ul>
{% else %}
<p class="index-empty">No posts yet.</p>
{% endif %}
