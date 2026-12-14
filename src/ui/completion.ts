export type SupportedShell = "bash" | "zsh" | "fish";

export const SUPPORTED_SHELLS: readonly SupportedShell[] = ["bash", "zsh", "fish"];

/**
 * Generates a shell completion script for `docket` subcommands and options.
 */
export function generateCompletionScript(shell: SupportedShell): string {
  switch (shell) {
    case "bash":
      return `# bash completion for docket
_docket_completions() {
  local cur prev commands
  COMPREPLY=()
  cur="\${COMP_WORDS[COMP_CWORD]}"
  prev="\${COMP_WORDS[COMP_CWORD-1]}"
  commands="preview doctor init verify grab release clean completion"

  if [[ \${COMP_CWORD} -eq 1 ]]; then
    COMPREPLY=( $(compgen -W "\${commands} --help --version" -- "\${cur}") )
    return 0
  fi

  case "\${prev}" in
    --agent)
      COMPREPLY=( $(compgen -W "claude codex" -- "\${cur}") )
      return 0
      ;;
    completion)
      COMPREPLY=( $(compgen -W "bash zsh fish" -- "\${cur}") )
      return 0
      ;;
  esac

  case "\${COMP_WORDS[1]}" in
    init)
      COMPREPLY=( $(compgen -W "--workflows --yes -y --help" -- "\${cur}") )
      ;;
    verify)
      COMPREPLY=( $(compgen -W "--base --trust-project --evidence --trust-base-config --output --json --help" -- "\${cur}") )
      ;;
    grab)
      COMPREPLY=( $(compgen -W "--trust-project --agent --max-turns --yes -y --help" -- "\${cur}") )
      ;;
    *)
      COMPREPLY=( $(compgen -W "--help" -- "\${cur}") )
      ;;
  esac
}
complete -F _docket_completions docket
`;

    case "zsh":
      return `#compdef docket

_docket() {
  local -a commands
  commands=(
    'preview:Inspect recent PRs without installation'
    'doctor:Verify git, gh CLI auth, and local coding agent availability'
    'init:Scaffold .specify/gates.yml and .specify/memory/constitution.md'
    'verify:Run deterministic diff and test gates against a base git ref'
    'grab:Lease an agent-ready issue, run local agent, verify gates, and open PR'
    'release:Release an active issue lease and clean up local worktree'
    'clean:Remove all local cached worktrees in ~/.docket/workspaces'
    'completion:Print shell completion script (bash, zsh, fish)'
  )

  _arguments -C \\
    '1:command:->cmds' \\
    '*::arg:->args'

  case "$state" in
    cmds)
      _describe 'command' commands
      ;;
    args)
      case $line[1] in
        init)
          _arguments '--workflows[Copy GitHub Actions workflow templates into .github/workflows]' '(-y --yes)'{-y,--yes}'[Accept detected defaults without prompts]'
          ;;
        verify)
          _arguments '--base[Base git ref]:ref:' '--trust-project[Allow project commands]' '--evidence[Observation]:text:' '--trust-base-config[Load gates.yml from base git ref]' '--output[Write JSON gate report to path]:file:_files' '--json[Print JSON report to stdout]'
          ;;
        grab)
          _arguments '--trust-project[Allow project commands]' '--agent[Local coding agent CLI]:agent:(claude codex)' '--max-turns[Max agent turns per attempt]:turns:' '(-y --yes)'{-y,--yes}'[Skip interactive diff confirmation]'
          ;;
        completion)
          _arguments '1:shell:(bash zsh fish)'
          ;;
      esac
      ;;
  esac
}

_docket "$@"
`;

    case "fish":
      return `# fish completion for docket
complete -c docket -f
complete -c docket -n '__fish_use_subcommand' -a 'preview' -d 'Inspect recent PRs without installation'
complete -c docket -n '__fish_use_subcommand' -a 'doctor' -d 'Verify git, gh CLI auth, and local coding agents'
complete -c docket -n '__fish_use_subcommand' -a 'init' -d 'Scaffold .specify/gates.yml and constitution.md'
complete -c docket -n '__fish_use_subcommand' -a 'verify' -d 'Run deterministic diff and test gates'
complete -c docket -n '__fish_use_subcommand' -a 'grab' -d 'Lease an issue, run agent, verify gates, and open PR'
complete -c docket -n '__fish_use_subcommand' -a 'release' -d 'Release an active lease and clean worktree'
complete -c docket -n '__fish_use_subcommand' -a 'clean' -d 'Remove all local cached worktrees'
complete -c docket -n '__fish_use_subcommand' -a 'completion' -d 'Print shell completion script'

complete -c docket -n '__fish_seen_subcommand_from init' -l workflows -d 'Copy GitHub Actions workflow templates'
complete -c docket -n '__fish_seen_subcommand_from init' -s y -l yes -d 'Accept detected defaults without prompts'
complete -c docket -n '__fish_seen_subcommand_from verify grab' -l trust-project -d 'Allow project commands'
complete -c docket -n '__fish_seen_subcommand_from verify' -l evidence -r -d 'Observation'
complete -c docket -n '__fish_seen_subcommand_from verify' -l base -d 'Base git ref' -r
complete -c docket -n '__fish_seen_subcommand_from verify' -l trust-base-config -d 'Load gates.yml from base ref'
complete -c docket -n '__fish_seen_subcommand_from verify' -l output -d 'Write JSON report to path' -r
complete -c docket -n '__fish_seen_subcommand_from verify' -l json -d 'Print JSON report to stdout'
complete -c docket -n '__fish_seen_subcommand_from grab' -l agent -d 'Coding agent (claude | codex)' -xa 'claude codex'
complete -c docket -n '__fish_seen_subcommand_from grab' -l max-turns -d 'Max turns per attempt' -r
complete -c docket -n '__fish_seen_subcommand_from grab' -s y -l yes -d 'Skip diff confirmation prompt'
complete -c docket -n '__fish_seen_subcommand_from completion' -a 'bash zsh fish'
`;
  }
}
