# Custom overlay for Claude Code release binaries.
#
# To update, run:
#   scripts/update-claude-code-overlay.sh <version|latest|stable>
# Hashes come from
# https://downloads.claude.ai/claude-code-releases/<version>/manifest.json.
final: prev: {
  claude-code = prev.stdenvNoCC.mkDerivation rec {
    pname = "claude-code";
    version = "2.1.354";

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
          "darwin-arm64" = "249230c523fc20284f09e5f944511769cc4662a0e5799b37dbe545bd8d887618";
          "darwin-x64" = "671920b2761e3bb95c2c2392d7500e1452d49662102b76c9e1125dbd00adf479";
          "linux-arm64" = "55193c39ec51dd1c4629b69717761f1ce4ff2fa1f119f8d9d99e5a23c27546ef";
          "linux-x64" = "90de4f327e39b750d9592f5c5254b398f43b5dbc6faa91dc688b7006966ed7e5";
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
