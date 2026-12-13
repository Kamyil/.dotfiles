# Custom overlay for Claude Code release binaries.
#
# To update, run:
#   scripts/update-claude-code-overlay.sh <version|latest|stable>
# Hashes come from
# https://downloads.claude.ai/claude-code-releases/<version>/manifest.json.
final: prev: {
  claude-code = prev.stdenvNoCC.mkDerivation rec {
    pname = "claude-code";
    version = "2.1.346";

    src =
      let
        platform =
          if prev.stdenv.isDarwin then
            if prev.stdenv.isAarch64 then "darwin-arm64" else "darwin-x64"
          else if prev.stdenv.isAarch64 then
            "linux-arm64"
          else
            "linux-x64";
        hashes = {
          "darwin-arm64" = "65f4f3b6c732e4207d2aec33a56242f7d56174de531c76ac7ac5af402dc62136";
          "darwin-x64" = "f82a20200d901a49b42fcfba618eabcce33c6f51858f96220ab3c6634bc63fba";
          "linux-arm64" = "da5e5a2b886c5d1322ceaeb7f187007f7fb43bed5420e570d8de7f136d2f9efb";
          "linux-x64" = "b76dfbed1b73751a5485bb8d44ea15325854909ac82010a77143b6210c220d06";
        };
      in
      prev.fetchurl {
        url = "https://downloads.claude.ai/claude-code-releases/${version}/${platform}/claude";
        sha256 = hashes.${platform};
      };

    __noChroot = prev.stdenv.hostPlatform.isDarwin;
    dontUnpack = true;
    dontBuild = true;
    dontStrip = true;

    nativeBuildInputs = [ prev.makeBinaryWrapper ]
      ++ prev.lib.optionals prev.stdenv.hostPlatform.isElf [ prev.autoPatchelfHook ];

    buildInputs = prev.lib.optionals prev.stdenv.hostPlatform.isLinux [ prev.alsa-lib ];

    installPhase = ''
      runHook preInstall

      install -d "$out/bin"
      install -Dm755 "$src" "$out/bin/claude"

      wrapProgram "$out/bin/claude" \
        --set DISABLE_AUTOUPDATER 1 \
        --set-default FORCE_AUTOUPDATE_PLUGINS 1 \
        --set DISABLE_INSTALLATION_CHECKS 1 \
        --set USE_BUILTIN_RIPGREP 0 \
        ${prev.lib.optionalString prev.stdenv.hostPlatform.isLinux ''
          --prefix LD_LIBRARY_PATH : ${prev.lib.makeLibraryPath [ prev.alsa-lib ]} \
        ''}--prefix PATH : ${prev.lib.makeBinPath (
          [ prev.procps prev.ripgrep ]
          ++ prev.lib.optionals prev.stdenv.hostPlatform.isLinux [ prev.bubblewrap prev.socat ]
        )}

      runHook postInstall
    '';

    meta = with prev.lib; {
      description = "Agentic coding tool that lives in your terminal";
      homepage = "https://github.com/anthropics/claude-code";
      license = licenses.unfree;
      platforms = [
        "x86_64-linux"
        "aarch64-linux"
        "x86_64-darwin"
        "aarch64-darwin"
      ];
      mainProgram = "claude";
    };
  };
}
