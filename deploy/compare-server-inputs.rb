# Spring or shared build changes require the full rollout. An AI-only change keeps Spring running.
require "open3"
require "yaml"

def git(*args)
  output, status = Open3.capture2("git", *args)
  abort "Could not read server build inputs from Git" unless status.success?
  output
end

# Paths an image never contains when its context's .dockerignore excludes them. Docs and
# evaluation records then reuse the published images instead of forcing an OCI rollout.
UNSHIPPED = { "**/*.md" => /\.md\z/, "evaluation/" => %r{\Aevaluation/} }.freeze

def context_files(revision, context)
  ignore, status = Open3.capture2("git", "show", "#{revision}:#{context}/.dockerignore", err: File::NULL)
  patterns = status.success? ? ignore.lines.map(&:strip) : []
  # A negation could put an excluded path back into the build, so compare everything.
  skipped = patterns.any? { |line| line.start_with?("!") } ? [] : UNSHIPPED.select { |pattern, _| patterns.include?(pattern) }.values
  entries = git("ls-tree", "-r", "-z", "--full-tree", revision, "--", "#{context}/").split("\0")
  abort "Missing image build context: #{context}" if entries.empty?
  entries.reject do |entry|
    path = entry.split("\t", 2).last.delete_prefix("#{context}/")
    skipped.any? { |rule| rule.match?(path) }
  end
end

def inputs(revision)
  abort "Invalid server revision" unless /\A[0-9a-f]{40}\z/.match?(revision)
  workflow = YAML.safe_load(git("show", "#{revision}:.github/workflows/validation.yml"))
  job = workflow.fetch("jobs").fetch("publish-server")
  builds = %w[spring ai].map do |id|
    step = job.fetch("steps").find { |candidate| candidate["id"] == id }
    abort "Missing image build step: #{id}" unless step
    options = step.fetch("with")
    context = options.fetch("context")
    [id, [context_files(revision, context), step.fetch("uses"), options, step["env"]]]
  end
  builder = job.fetch("steps").find { |step| step.fetch("uses", "").start_with?("docker/setup-buildx-action@") }
  abort "Missing Docker builder" unless builder
  publisher = git("rev-parse", "--verify", "#{revision}:deploy/publish-server-release.sh").strip
  builds.to_h.merge("shared" => [builder.values_at("uses", "with", "env"), workflow["env"], job["env"], publisher])
end

abort "Expected published and target revisions" unless ARGV.length == 2
published, target = ARGV.map { |revision| inputs(revision) }
if published == target
  puts "reuse"
elsif published.values_at("shared", "spring") == target.values_at("shared", "spring")
  puts "ai"
else
  puts "build"
end
