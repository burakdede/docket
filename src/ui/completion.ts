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
  commands="preview list inspect doctor init verify grab resume submit release clean completion"

  if [[ \${COMP_CWORD} -eq 1 ]]; then
    COMPREPLY=( $(compgen -W "\${commands} --help --version" -- "\${cur}") )
    return 0
  fi

  case "\${prev}" in
    --agent)
      if [[ "\${COMP_WORDS[1]}" == inspect ]]; then return 0; fi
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
      COMPREPLY=( $(compgen -W "--local --dry-run --ci-workflow --help" -- "\${cur}") )
      ;;
    verify)
      COMPREPLY=( $(compgen -W "--base --trust-project --evidence --trust-base-config --output --json --help" -- "\${cur}") )
      ;;
    submit)
      COMPREPLY=( $(compgen -W "--body-file --template --title --json --help" -- "\${cur}") )
      ;;
    inspect)
      COMPREPLY=( $(compgen -W "--agent --format --json --help" -- "\${cur}") )
      ;;
    grab)
      COMPREPLY=( $(compgen -W "--no-wait --trust-project --assisted --agent --no-retry --max-turns --json --help" -- "\${cur}") )
      ;;
    resume)
      COMPREPLY=( $(compgen -W "--trust-project --assisted --agent --no-retry --max-turns --json --help" -- "\${cur}") )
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
    'inspect:Check ownership'
    'list:List invitations'
    'doctor:Verify git, gh CLI auth, and local coding agent availability'
    'init:Prepare GitHub workflows'
    'verify:Run deterministic diff and test gates against a base git ref'
    'grab:Check ownership and prepare local work'
    'resume:Continue an existing PR'
    'submit:Review and publish a draft'
    'release:Release a grant and keep files'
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
          _arguments '*--ci-workflow[Refresh after CI]:workflow:' '--workflows[Copy GitHub Actions workflow templates into .github/workflows]' '--local[Add local checks]' '--dry-run[Inspect conflicts]'
          ;;
        verify)
          _arguments '--base[Base git ref]:ref:' '--trust-project[Allow project commands]' '--evidence[Observation]:text:' '--trust-base-config[Load gates.yml from base git ref]' '--output[Write JSON gate report to path]:file:_files' '--json[Print JSON report to stdout]'
          ;;
        submit)
          _arguments '--body-file[Contributor PR body]:file:_files' '--template[Project template]:file:_files' '--title[Title]:title:' '--json[Preview JSON]'
          ;;
        inspect)
          _arguments '--agent[Check assistance rules]' '--format[Output format]:format:(terminal markdown json)' '--json[Print JSON]'
          ;;
        grab)
          _arguments '--no-wait[Return after requesting a claim]' '--trust-project[Allow project commands]' '--assisted[Use the current agent session]' '--agent[Local coding agent CLI]:agent:(claude codex)' '--no-retry[Skip the second agent run]' '--max-turns[Claude turns per attempt]:turns:' '--json[Print JSON]'
          ;;
        resume)
          _arguments '--trust-project[Allow project commands]' '--assisted[Use the current agent session]' '--agent[Local coding agent CLI]:agent:(claude codex)' '--no-retry[Skip the second agent run]' '--max-turns[Claude turns per attempt]:turns:' '--json[Print JSON]'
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
complete -c docket -n '__fish_use_subcommand' -a 'inspect list submit'
complete -c docket -n '__fish_use_subcommand' -a 'doctor' -d 'Verify git, gh CLI auth, and local coding agents'
complete -c docket -n '__fish_use_subcommand' -a 'init' -d 'Prepare GitHub workflows'
complete -c docket -n '__fish_use_subcommand' -a 'verify' -d 'Run deterministic diff and test gates'
complete -c docket -n '__fish_use_subcommand' -a 'resume' -d 'Continue an existing PR'
complete -c docket -n '__fish_use_subcommand' -a 'grab' -d 'Check ownership and prepare local work'
complete -c docket -n '__fish_use_subcommand' -a 'release' -d 'Release a grant and keep files'
complete -c docket -n '__fish_use_subcommand' -a 'clean' -d 'Remove all local cached worktrees'
complete -c docket -n '__fish_use_subcommand' -a 'completion' -d 'Print shell completion script'

complete -c docket -n '__fish_seen_subcommand_from submit' -l body-file -r -F -d 'Contributor PR body'
complete -c docket -n '__fish_seen_subcommand_from inspect' -l agent -d 'Check assistance rules'
complete -c docket -n '__fish_seen_subcommand_from init' -l ci-workflow -r -d 'Refresh after CI'
complete -c docket -n '__fish_seen_subcommand_from init' -l workflows -d 'Copy GitHub Actions workflow templates'
complete -c docket -n '__fish_seen_subcommand_from verify grab resume' -l trust-project -d 'Allow project commands'
complete -c docket -n '__fish_seen_subcommand_from verify' -l evidence -r -d 'Observation'
complete -c docket -n '__fish_seen_subcommand_from verify' -l base -d 'Base git ref' -r
complete -c docket -n '__fish_seen_subcommand_from verify' -l trust-base-config -d 'Load gates.yml from base ref'
complete -c docket -n '__fish_seen_subcommand_from verify' -l output -d 'Write JSON report to path' -r
complete -c docket -n '__fish_seen_subcommand_from verify' -l json -d 'Print JSON report to stdout'
complete -c docket -n '__fish_seen_subcommand_from grab' -l no-wait -d 'Return after requesting a claim'
complete -c docket -n '__fish_seen_subcommand_from grab resume' -l assisted -d 'Use the current agent session'
complete -c docket -n '__fish_seen_subcommand_from grab resume' -l agent -d 'Coding agent (claude | codex)' -xa 'claude codex'
complete -c docket -n '__fish_seen_subcommand_from grab resume' -l no-retry -d 'Skip the second agent run'
complete -c docket -n '__fish_seen_subcommand_from grab resume' -l max-turns -d 'Claude turns per attempt' -r
complete -c docket -n '__fish_seen_subcommand_from completion' -a 'bash zsh fish'
`;
  }
}
