#!/usr/bin/env ruby
# frozen_string_literal: true

require "date"
require "fileutils"
require "json"
require "net/http"
require "open3"
require "optparse"
require "set"
require "time"
require "tmpdir"
require "uri"
require "yaml"

ROOT = File.expand_path("..", __dir__)
CONFIG_PATH = File.join(ROOT, "_data", "stats_config.yml")
OUTPUT_PATH = File.join(ROOT, "_data", "stats.json")
API_BASE = "https://api.github.com"
API_VERSION = "2022-11-28"
WINDOW_KEYS = %w[7d 30d 12m].freeze
MONTH_ABBR = %w[Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec].freeze
PRIVATE_KEY = "__private__"
OTHER_KEY = "__other__"
PRIVATE_LABEL = "Private repositories"
OTHER_LABEL = "Other repositories"
GIT_LOG_FORMAT = "%x1e%H%x1f%at%x1f%ae%x1f%an"

class StatsError < StandardError; end

def load_config
  raw = YAML.safe_load(File.read(CONFIG_PATH), aliases: true)
  raise StatsError, "Config must be a mapping: #{CONFIG_PATH}" unless raw.is_a?(Hash)

  raw
rescue Psych::Exception => e
  raise StatsError, "Could not parse #{CONFIG_PATH}: #{e.message}"
end

def github_request(url, token:, accept: "application/vnd.github+json")
  uri = URI(url)
  request = Net::HTTP::Get.new(uri)
  request["Accept"] = accept
  request["User-Agent"] = "portfolio-stats-sync"
  request["X-GitHub-Api-Version"] = API_VERSION
  request["Authorization"] = "Bearer #{token}" if token && !token.empty?

  Net::HTTP.start(
    uri.host,
    uri.port,
    use_ssl: uri.scheme == "https",
    open_timeout: 20,
    read_timeout: 90
  ) { |http| http.request(request) }
end

def next_page_link(header)
  return nil if header.nil? || header.empty?

  header.split(",").each do |part|
    match = part.match(/<([^>]+)>;\s*rel="next"/)
    return match[1] if match
  end
  nil
end

def list_repositories(username, token, public_only:)
  use_auth = token && !token.empty? && !public_only
  first_url =
    if use_auth
      "#{API_BASE}/user/repos?#{URI.encode_www_form(affiliation: 'owner', per_page: 100, sort: 'pushed')}"
    else
      "#{API_BASE}/users/#{URI.encode_www_form_component(username)}/repos?#{URI.encode_www_form(per_page: 100, sort: 'pushed')}"
    end

  repositories = []
  url = first_url
  loop do
    response = github_request(url, token: use_auth ? token : nil)
    unless response.is_a?(Net::HTTPSuccess)
      raise StatsError, "GitHub API failed while listing repositories (HTTP #{response.code})"
    end

    page = JSON.parse(response.body)
    raise StatsError, "Unexpected GitHub API response while listing repositories" unless page.is_a?(Array)

    repositories.concat(page)
    break if page.length < 100

    url = next_page_link(response["Link"])
    break if url.nil?
  end
  repositories
rescue JSON::ParserError
  raise StatsError, "Unexpected GitHub API response while listing repositories"
end

def author_matches?(email, name, author_emails, author_names, noreply_regex)
  email_key = email.to_s.strip.downcase
  name_key = name.to_s.strip.downcase
  return true if author_emails.include?(email_key)
  return true if noreply_regex.match?(email_key)
  return true if author_names.include?(name_key)

  false
end

def resolve_rename_path(path)
  resolved = path.gsub(/\{([^{}]*) => ([^{}]*)\}/) { Regexp.last_match(2) }
  resolved = resolved.split(" => ").last if resolved.include?(" => ")
  resolved.strip
end

def parse_git_log(output, shallow_commits)
  commits = []
  current = nil

  output.each_line do |raw_line|
    line = raw_line.chomp("\n").sub(/\r\z/, "")
    if line.start_with?("\x1e")
      fields = line[1..].split("\x1f", 4)
      next unless fields.length == 4

      sha, timestamp, email, name = fields
      if shallow_commits.include?(sha)
        current = nil
        next
      end

      current = { sha: sha, timestamp: timestamp.to_i, email: email, name: name, files: [] }
      commits << current
    elsif current && !line.empty?
      parts = line.split("\t", 3)
      next unless parts.length == 3

      added, deleted, path = parts
      next if added == "-" || deleted == "-" || path.nil? || path.empty?

      current[:files] << {
        added: added.to_i,
        deleted: deleted.to_i,
        path: resolve_rename_path(path)
      }
    end
  end

  commits
end

def read_shallow_commits(repo_dir)
  candidates = []
  output, _error, status = Open3.capture3("git", "-C", repo_dir, "rev-parse", "--git-path", "shallow")
  if status.success?
    path = output.strip
    candidates << (path.start_with?("/") ? path : File.expand_path(path, repo_dir)) unless path.empty?
  end
  candidates << File.join(repo_dir, "shallow")

  file = candidates.find { |candidate| File.file?(candidate) }
  return Set.new if file.nil?

  File.readlines(file, chomp: true).map(&:strip).reject(&:empty?).to_set
end

def run_git(args, env:, chdir: nil)
  options = chdir ? { chdir: chdir } : {}
  _stdout, _stderr, status = Open3.capture3(env, "git", *args, **options)
  status.success?
end

def prepare_git_env(tmpdir, token, public_only)
  env = { "GIT_TERMINAL_PROMPT" => "0" }
  return env if token.nil? || token.empty? || public_only

  askpass_path = File.join(tmpdir, "askpass.sh")
  File.write(askpass_path, <<~'SH')
    #!/bin/sh
    case "$1" in
      Username*) printf '%s\n' "x-access-token" ;;
      *) printf '%s\n' "$STATS_GIT_TOKEN" ;;
    esac
  SH
  File.chmod(0o700, askpass_path)
  env["GIT_ASKPASS"] = askpass_path
  env["STATS_GIT_TOKEN"] = token
  env
end

def clone_repository(full_name, branch, target_dir, shallow_since, git_env)
  url = "https://github.com/#{full_name}.git"
  base_args = ["-c", "credential.helper=", "clone", "--quiet", "--bare", "--single-branch"]
  base_args += ["--branch", branch] unless branch.nil? || branch.empty?

  shallow_args = base_args + ["--shallow-since=#{shallow_since.utc.iso8601}", url, target_dir]
  return true if run_git(shallow_args, env: git_env)

  FileUtils.rm_rf(target_dir)
  full_args = base_args + [url, target_dir]
  run_git(full_args, env: git_env)
end

def excluded_path?(path, patterns)
  flags = File::FNM_PATHNAME | File::FNM_EXTGLOB | File::FNM_DOTMATCH
  patterns.any? { |pattern| File.fnmatch?(pattern, path, flags) }
end

def source_language(path, language_map, exclude_patterns)
  clean = path.to_s.sub(%r{\A\./}, "")
  return nil if clean.empty? || excluded_path?(clean, exclude_patterns)

  extension = File.extname(clean).sub(/\A\./, "").downcase
  return nil if extension.empty?

  language_map[extension]
end

def extract_commit_data(files, language_map, exclude_patterns)
  additions = 0
  deletions = 0
  language_totals = {}

  files.each do |file|
    language = source_language(file[:path], language_map, exclude_patterns)
    next if language.nil?
    next if file[:added].zero? && file[:deleted].zero?

    additions += file[:added]
    deletions += file[:deleted]
    entry = (language_totals[language] ||= { additions: 0, deletions: 0 })
    entry[:additions] += file[:added]
    entry[:deletions] += file[:deleted]
  end

  return nil if additions + deletions <= 0

  { additions: additions, deletions: deletions, languages: language_totals }
end

def quantile(sorted_values, probability)
  return 0.0 if sorted_values.empty?
  return sorted_values.first.to_f if sorted_values.length == 1

  position = (sorted_values.length - 1) * probability
  lower = position.floor
  upper = position.ceil
  return sorted_values[lower].to_f if lower == upper

  sorted_values[lower] + (position - lower) * (sorted_values[upper] - sorted_values[lower])
end

def box_stats(values)
  sorted = values.sort
  q1 = quantile(sorted, 0.25)
  median = quantile(sorted, 0.5)
  q3 = quantile(sorted, 0.75)
  iqr = q3 - q1
  lower_fence = q1 - 1.5 * iqr
  upper_fence = q3 + 1.5 * iqr
  whisker_low = sorted.find { |value| value >= lower_fence } || sorted.first
  whisker_high = sorted.reverse.find { |value| value <= upper_fence } || sorted.last
  outliers = sorted.select { |value| value < lower_fence || value > upper_fence }

  {
    "count" => sorted.length,
    "q1" => q1.round(2),
    "median" => median.round(2),
    "q3" => q3.round(2),
    "whiskerLow" => whisker_low.to_f.round(2),
    "whiskerHigh" => whisker_high.to_f.round(2),
    "outliers" => outliers
  }
end

def longest_streak(active_dates)
  longest = 0
  current = 0
  previous = nil

  active_dates.to_a.sort.each do |date|
    current = previous && date == previous + 1 ? current + 1 : 1
    longest = current if current > longest
    previous = date
  end
  longest
end

def current_streak(active_dates, end_date)
  cursor =
    if active_dates.include?(end_date)
      end_date
    elsif active_dates.include?(end_date - 1)
      end_date - 1
    else
      return 0
    end

  streak = 0
  while active_dates.include?(cursor)
    streak += 1
    cursor -= 1
  end
  streak
end

def day_label(date)
  "#{MONTH_ABBR[date.month - 1]} #{date.day}"
end

def month_label(date)
  "#{MONTH_ABBR[date.month - 1]} '#{format('%02d', date.year % 100)}"
end

def bucket_spec(range_key, start_date, end_date)
  case range_key
  when "7d"
    (start_date..end_date).map do |date|
      { key: date.iso8601, start: date, end: date, label: day_label(date), days: 1 }
    end
  when "30d"
    groups = Hash.new { |hash, key| hash[key] = [] }
    (start_date..end_date).each do |date|
      week_start = date - ((date.wday + 6) % 7)
      groups[week_start] << date
    end
    groups.keys.sort.map do |week_start|
      dates = groups[week_start]
      bucket_start = dates.min
      {
        key: bucket_start.iso8601,
        start: bucket_start,
        end: dates.max,
        label: day_label(bucket_start),
        days: dates.length
      }
    end
  when "12m"
    buckets = []
    cursor = Date.new(start_date.year, start_date.month, 1)
    last_month = Date.new(end_date.year, end_date.month, 1)
    while cursor <= last_month
      month_end = Date.new(cursor.year, cursor.month, -1)
      bucket_start = [cursor, start_date].max
      bucket_end = [month_end, end_date].min
      buckets << {
        key: bucket_start.iso8601,
        start: bucket_start,
        end: bucket_end,
        label: month_label(cursor),
        days: (bucket_start..bucket_end).count
      }
      cursor = Date.new(cursor.year, cursor.month, 1) >> 1
    end
    buckets
  else
    raise StatsError, "Unsupported window key: #{range_key}"
  end
end

def aggregate_window(range_key, days, records, descriptors, end_date, top_languages)
  start_date = end_date - (days - 1)
  buckets = bucket_spec(range_key, start_date, end_date)
  bucket_by_date = {}
  buckets.each_with_index do |bucket, index|
    (bucket[:start]..bucket[:end]).each { |date| bucket_by_date[date] = index }
  end

  heatmap = Array.new(7) { Array.new(24, 0) }
  commits_by_bucket = Array.new(buckets.length, 0)
  sizes_by_bucket = Array.new(buckets.length) { [] }
  active_by_bucket = Array.new(buckets.length) { Set.new }
  repo_bucket_additions = Array.new(buckets.length) { Hash.new(0) }
  language_totals = {}
  repo_totals = {}
  active_dates = Set.new
  all_sizes = []
  total_additions = 0
  total_deletions = 0
  total_commits = 0

  records.each do |record|
    next if record[:date] < start_date || record[:date] > end_date

    bucket_index = bucket_by_date[record[:date]]
    next if bucket_index.nil?

    additions = record[:additions]
    deletions = record[:deletions]
    total_additions += additions
    total_deletions += deletions
    total_commits += 1
    active_dates << record[:date]
    all_sizes << record[:size]
    heatmap[record[:wday]][record[:hour]] += 1
    commits_by_bucket[bucket_index] += 1
    sizes_by_bucket[bucket_index] << record[:size]
    active_by_bucket[bucket_index] << record[:date]

    record[:languages].each do |language, stats|
      entry = (language_totals[language] ||= {
        "language" => language,
        "additions" => 0,
        "deletions" => 0,
        "commits" => 0,
        "other" => false
      })
      entry["additions"] += stats[:additions]
      entry["deletions"] += stats[:deletions]
      entry["commits"] += 1
    end

    repo_key = record[:repo_key]
    repo_entry = (repo_totals[repo_key] ||= {
      key: repo_key,
      additions: 0,
      deletions: 0,
      commits: 0,
      last_commit: nil
    })
    repo_entry[:additions] += additions
    repo_entry[:deletions] += deletions
    repo_entry[:commits] += 1
    if repo_entry[:last_commit].nil? || record[:date] > repo_entry[:last_commit]
      repo_entry[:last_commit] = record[:date]
    end
    repo_bucket_additions[bucket_index][repo_key] += additions
  end

  sorted_languages = language_totals.values.sort_by do |entry|
    [-entry["additions"] - entry["deletions"], -entry["additions"], entry["language"].downcase]
  end
  top_language_entries = sorted_languages.first(top_languages)
  remaining_languages = sorted_languages.drop(top_languages)
  languages = top_language_entries
  if remaining_languages.any?
    other = {
      "language" => "Other",
      "additions" => remaining_languages.sum { |entry| entry["additions"] },
      "deletions" => remaining_languages.sum { |entry| entry["deletions"] },
      "commits" => remaining_languages.sum { |entry| entry["commits"] },
      "other" => true
    }
    languages = top_language_entries + [other]
  end

  repos = repo_totals.values.map do |entry|
    descriptor = descriptors[entry[:key]]
    {
      "key" => entry[:key],
      "name" => descriptor[:private] ? PRIVATE_LABEL : descriptor[:name],
      "url" => descriptor[:private] ? nil : descriptor[:url],
      "private" => descriptor[:private],
      "additions" => entry[:additions],
      "deletions" => entry[:deletions],
      "commits" => entry[:commits],
      "last_commit" => entry[:last_commit]&.iso8601
    }
  end
  repos.sort_by! { |entry| [-entry["additions"], -entry["deletions"], -entry["commits"], entry["name"].downcase] }

  sorted_sizes = all_sizes.sort
  median_size = sorted_sizes.empty? ? 0 : quantile(sorted_sizes, 0.5).round(2)
  p90_size = sorted_sizes.empty? ? 0 : quantile(sorted_sizes, 0.9).round(2)

  summary = {
    "additions" => total_additions,
    "deletions" => total_deletions,
    "net" => total_additions - total_deletions,
    "commits" => total_commits,
    "active_days" => active_dates.length,
    "total_days" => days,
    "avg_commits_per_week" => (total_commits.to_f / (days / 7.0)).round(2),
    "median_commit_size" => median_size,
    "p90_commit_size" => p90_size,
    "current_streak" => current_streak(active_dates, end_date),
    "longest_streak" => longest_streak(active_dates)
  }

  commit_boxes = buckets.each_with_index.filter_map do |bucket, index|
    values = sizes_by_bucket[index]
    next if values.empty?

    stats = box_stats(values)
    {
      "start" => bucket[:start].iso8601,
      "label" => bucket[:label],
      "count" => stats["count"],
      "q1" => stats["q1"],
      "median" => stats["median"],
      "q3" => stats["q3"],
      "whiskerLow" => stats["whiskerLow"],
      "whiskerHigh" => stats["whiskerHigh"],
      "outliers" => stats["outliers"]
    }
  end

  active_buckets = buckets.each_with_index.map do |bucket, index|
    {
      "start" => bucket[:start].iso8601,
      "label" => bucket[:label],
      "active_days" => active_by_bucket[index].length,
      "days" => bucket[:days],
      "commits" => commits_by_bucket[index]
    }
  end

  {
    "start" => start_date.iso8601,
    "end" => end_date.iso8601,
    "days" => days,
    "summary" => summary,
    "languages" => languages,
    "repos" => repos,
    "heatmap" => heatmap,
    "commitBoxes" => commit_boxes,
    "activeBuckets" => active_buckets,
    "_buckets" => buckets,
    "_repo_bucket_additions" => repo_bucket_additions,
    "_repo_totals" => repo_totals
  }
end

def apply_focus(windows, descriptors, top_repos)
  twelve_months = windows["12m"]
  master_public = twelve_months["repos"].reject { |entry| entry["private"] }.first(top_repos).map { |entry| entry["key"] }

  series_for = lambda do |key|
    case key
    when PRIVATE_KEY
      { "key" => key, "label" => PRIVATE_LABEL, "url" => nil, "private" => true }
    when OTHER_KEY
      { "key" => key, "label" => OTHER_LABEL, "url" => nil, "private" => false }
    else
      descriptor = descriptors[key]
      { "key" => key, "label" => descriptor[:name], "url" => descriptor[:url], "private" => false }
    end
  end

  windows.each_value do |window|
    totals = window["_repo_totals"]
    selected = []
    master_public.each do |key|
      additions = totals[key] ? totals[key][:additions] : 0
      selected << key if additions.positive?
    end
    private_additions = totals[PRIVATE_KEY] ? totals[PRIVATE_KEY][:additions] : 0
    selected << PRIVATE_KEY if private_additions.positive?

    master_total = master_public.sum { |key| totals[key] ? totals[key][:additions] : 0 } + private_additions
    other_additions = window["summary"]["additions"] - master_total
    selected << OTHER_KEY if other_additions.positive?

    series = selected.map { |key| series_for.call(key) }
    points = []
    window["_buckets"].each_with_index do |bucket, index|
      bucket_additions = window["_repo_bucket_additions"][index] || {}
      selected.each_with_index do |key, order|
        additions =
          case key
          when PRIVATE_KEY
            bucket_additions[PRIVATE_KEY].to_i
          when OTHER_KEY
            bucket_additions.sum do |repo_key, value|
              master_public.include?(repo_key) || repo_key == PRIVATE_KEY ? 0 : value.to_i
            end
          else
            bucket_additions[key].to_i
          end
        points << {
          "start" => bucket[:start].iso8601,
          "bucket" => bucket[:label],
          "key" => key,
          "series" => series_for.call(key)["label"],
          "additions" => additions,
          "order" => order
        }
      end
    end

    window["focus"] = { "series" => series, "points" => points }
  end
end

def build_daily(records, start_date, end_date)
  extended_start = start_date - 6
  dates = (extended_start..end_date).to_a
  by_date = Hash.new { |hash, key| hash[key] = { additions: 0, deletions: 0, commits: 0 } }

  records.each do |record|
    next if record[:date] < extended_start || record[:date] > end_date

    entry = by_date[record[:date]]
    entry[:additions] += record[:additions]
    entry[:deletions] += record[:deletions]
    entry[:commits] += 1
  end

  rolling = {}
  dates.each_with_index do |date, index|
    next if date < start_date

    window_dates = dates[[index - 6, 0].max..index]
    additions_sum = window_dates.sum { |day| by_date[day][:additions] }
    deletions_sum = window_dates.sum { |day| by_date[day][:deletions] }
    rolling[date] = {
      "rolling7Additions" => (additions_sum / 7.0).round(2),
      "rolling7Deletions" => (deletions_sum / 7.0).round(2),
      "rolling7Net" => ((additions_sum - deletions_sum) / 7.0).round(2)
    }
  end

  (start_date..end_date).map do |date|
    entry = by_date[date]
    {
      "date" => date.iso8601,
      "additions" => entry[:additions],
      "deletions" => entry[:deletions],
      "commits" => entry[:commits]
    }.merge(rolling[date])
  end
end

def repo_owner_matches?(repository, username)
  login = repository.dig("owner", "login").to_s
  login.casecmp?(username)
end

def repo_excluded?(repository, excluded_names)
  name = repository["name"].to_s.downcase
  full_name = repository["full_name"].to_s.downcase
  excluded_names.include?(name) || excluded_names.include?(full_name)
end

def push_time_before?(repository, cutoff_time)
  pushed_at = repository["pushed_at"]
  return false if pushed_at.nil? || pushed_at.empty?

  Time.iso8601(pushed_at) < cutoff_time
rescue ArgumentError
  false
end

def main
  options = { public_only: false }
  OptionParser.new do |parser|
    parser.on("--public-only", "Use only public repositories and skip authentication") do
      options[:public_only] = true
    end
  end.parse!(ARGV)

  config = load_config
  username = config.fetch("username").to_s
  raise StatsError, "Missing username in #{CONFIG_PATH}" if username.empty?

  timezone = config.fetch("timezone", "UTC").to_s
  ENV["TZ"] = timezone

  window_config = config.fetch("windows")
  raise StatsError, "windows must be a mapping" unless window_config.is_a?(Hash)

  window_days = {}
  WINDOW_KEYS.each do |key|
    value = window_config[key] || window_config[key.to_sym]
    raise StatsError, "Missing window #{key} in #{CONFIG_PATH}" if value.nil?
    days = value.to_i
    raise StatsError, "Window #{key} must be positive" unless days.positive?
    window_days[key] = days
  end

  include_private = config.fetch("include_private", true) == true
  include_forks = config.fetch("include_forks", false) == true
  hide_private_names = config.fetch("hide_private_names", true) == true
  raise StatsError, "hide_private_names must stay true for this public site" unless hide_private_names

  top_repos = config.fetch("top_repos", 6).to_i.clamp(1, 12)
  top_languages = config.fetch("top_languages", 8).to_i.clamp(1, 20)
  shallow_months = config.fetch("shallow_months", 14).to_i.clamp(13, 60)
  max_repo_size_kb = config.fetch("max_repo_size_mb", 750).to_i * 1024

  token = ENV.fetch("STATS_TOKEN", "").to_s.strip
  token = nil if token.empty?
  public_only = options[:public_only]

  if include_private && !public_only && token.nil?
    raise StatsError,
          "STATS_TOKEN is required because include_private is true. " \
          "Add a PAT with repo access as the STATS_TOKEN secret, " \
          "or run with --public-only for a public-only snapshot."
  end

  author_emails = Array(config["author_emails"]).map { |email| email.to_s.strip.downcase }.reject(&:empty?).to_set
  author_names = Array(config["author_names"]).map { |name| name.to_s.strip.downcase }.reject(&:empty?).to_set
  noreply_regex = /\A(?:\d+\+)?#{Regexp.escape(username)}@users\.noreply\.github\.com\z/i

  language_map = {}
  (config["languages"] || {}).each do |extension, language|
    language_map[extension.to_s.downcase] = language.to_s
  end
  raise StatsError, "No languages configured in #{CONFIG_PATH}" if language_map.empty?

  exclude_patterns = Array(config["exclude_paths"]).map(&:to_s)
  exclude_repos = Array(config["exclude_repos"]).map { |name| name.to_s.strip.downcase }.reject(&:empty?).to_set

  now = Time.now
  end_date = Date.new(now.year, now.month, now.day)
  start_12m = end_date - (window_days["12m"] - 1)
  rolling_start = start_12m - 6
  cutoff_time = Time.utc(start_12m.year, start_12m.month, start_12m.day)
  shallow_since = Time.utc(end_date.year, end_date.month, end_date.day) - (shallow_months * 31 * 86_400)

  repositories = list_repositories(username, token, public_only: public_only)
  selected_repos = []
  skipped = 0
  repositories.each do |repository|
    name = repository["name"].to_s
    next skipped += 1 unless repo_owner_matches?(repository, username)
    next skipped += 1 if repository["fork"] == true && !include_forks
    next skipped += 1 if repository["private"] == true && (!include_private || public_only)
    next skipped += 1 if repository["disabled"] == true
    next skipped += 1 if repo_excluded?(repository, exclude_repos)
    next skipped += 1 if repository["size"].to_i.zero?
    next skipped += 1 if repository["size"].to_i > max_repo_size_kb
    next skipped += 1 if push_time_before?(repository, cutoff_time)
    next skipped += 1 if name.empty?

    selected_repos << repository
  end
  selected_repos.sort_by! { |repository| repository["full_name"].to_s.downcase }

  descriptors = {}
  selected_repos.each do |repository|
    is_private = repository["private"] == true
    if is_private
      descriptors[PRIVATE_KEY] = { name: PRIVATE_LABEL, url: nil, private: true }
    else
      name = repository["name"].to_s
      url = repository["html_url"].to_s
      url = "https://github.com/#{username}/#{name}" if url.empty?
      descriptors[name] = { name: name, url: url, private: false }
    end
  end

  records = []
  processed_count = 0
  includes_private = false

  Dir.mktmpdir("portfolio-stats-") do |tmpdir|
    git_env = prepare_git_env(tmpdir, token, public_only)

    selected_repos.each_with_index do |repository, index|
      is_private = repository["private"] == true
      repo_dir = File.join(tmpdir, "repo-#{index}")
      full_name = repository["full_name"].to_s
      branch = repository["default_branch"].to_s

      puts "Processing repository #{index + 1}/#{selected_repos.length}..." if ((index + 1) % 5).zero? || index == selected_repos.length - 1

      cloned = clone_repository(full_name, branch, repo_dir, shallow_since, git_env)
      unless cloned
        warn "  ! Skipped a #{is_private ? 'private' : 'public'} repository (clone failed)."
        next
      end
      processed_count += 1
      includes_private = true if is_private

      shallow_commits = read_shallow_commits(repo_dir)
      log_output, _log_error, log_status = Open3.capture3(
        "git", "-C", repo_dir, "log", "--no-merges", "--no-color", "-M", "--numstat", "--format=#{GIT_LOG_FORMAT}"
      )
      unless log_status.success?
        warn "  ! Skipped a #{is_private ? 'private' : 'public'} repository (history read failed)."
        FileUtils.rm_rf(repo_dir)
        next
      end

      parsed_commits = parse_git_log(log_output, shallow_commits)
      repo_key = is_private ? PRIVATE_KEY : repository["name"].to_s
      descriptor = descriptors[repo_key]
      raise StatsError, "Missing repository descriptor" if descriptor.nil?

      parsed_commits.each do |commit|
        next unless author_matches?(commit[:email], commit[:name], author_emails, author_names, noreply_regex)

        commit_time = Time.at(commit[:timestamp]).getlocal
        date = Date.new(commit_time.year, commit_time.month, commit_time.day)
        next if date < rolling_start || date > end_date

        extracted = extract_commit_data(commit[:files], language_map, exclude_patterns)
        next if extracted.nil?

        records << {
          date: date,
          hour: commit_time.hour,
          wday: (date.wday + 6) % 7,
          repo_key: repo_key,
          additions: extracted[:additions],
          deletions: extracted[:deletions],
          size: extracted[:additions] + extracted[:deletions],
          languages: extracted[:languages]
        }
      end

      FileUtils.rm_rf(repo_dir)
    end
  end

  raise StatsError, "No source-code commits matched the configured authors in the selected repositories" if records.empty?

  windows = {}
  WINDOW_KEYS.each do |key|
    windows[key] = aggregate_window(key, window_days[key], records, descriptors, end_date, top_languages)
  end
  apply_focus(windows, descriptors, top_repos)

  WINDOW_KEYS.each do |key|
    windows[key].delete("_buckets")
    windows[key].delete("_repo_bucket_additions")
    windows[key].delete("_repo_totals")
  end

  daily = build_daily(records, start_12m, end_date)

  payload = {
    "meta" => {
      "schema" => 1,
      "generated_at" => now.utc.iso8601,
      "username" => username,
      "timezone" => timezone,
      "window_end" => end_date.iso8601,
      "data_start" => start_12m.iso8601,
      "excluded_repos" => Array(config["exclude_repos"]).map(&:to_s),
      "exclude_forks" => !include_forks,
      "includes_private" => includes_private,
      "repositories_analyzed" => processed_count,
      "source_only" => true
    },
    "daily" => daily,
    "windows" => windows
  }

  json = JSON.generate(payload) + "\n"
  existing = File.file?(OUTPUT_PATH) ? File.read(OUTPUT_PATH) : nil
  if existing == json
    puts "Stats unchanged (kept #{File.basename(OUTPUT_PATH)})."
  else
    File.write(OUTPUT_PATH, json)
    puts "Wrote #{OUTPUT_PATH.sub("#{ROOT}/", "")}: #{daily.length} days, #{records.length} commits, #{processed_count} repositories (#{skipped} skipped)."
  end
end

begin
  main
rescue StatsError => e
  warn "Stats sync failed: #{e.message}"
  exit 1
end
