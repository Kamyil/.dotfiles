# Codex CLI release binaries for the supported macOS and NixOS hosts.
final: prev:
let
  version = "0.179.0";
  platform =
    if prev.stdenv.hostPlatform.system == "aarch64-darwin" then
      "aarch64-apple-darwin"
    else if prev.stdenv.hostPlatform.system == "x86_64-linux" then
      "x86_64-unknown-linux-musl"
    else
      throw "codex overlay: unsupported system ${prev.stdenv.hostPlatform.system}";
  hashes = {
    aarch64-apple-darwin = "sha256-KE8rycVwNcIVAsy+xk/+4POxD4afhMY5ss+vY2yb+2A=";
    x86_64-unknown-linux-musl = "sha256-i0ZdIchVR5g+K0x4n1wFB1t0b8/3zWdFW2VIHHjJPnQ=";
  };
  hostHashes = {
    aarch64-apple-darwin = "sha256-Rq4HmsI2L+CKodm1T8FOcskPeYankzZlpn8bH5Y7eDk=";
    x86_64-unknown-linux-musl = "sha256-ONbu0Km9fHqtnQOMmpw7rTbt9mm5UjrsRyOr7xGzdjo=";
  };
in
{
  codex = prev.stdenvNoCC.mkDerivation {
    pname = "codex";
    inherit version;

    src = prev.fetchurl {
      url = "https://github.com/openai/codex/releases/download/rust-v${version}/codex-${platform}.tar.gz";
      hash = hashes.${platform};
    };
    hostSrc = prev.fetchurl {
      url = "https://github.com/openai/codex/releases/download/rust-v${version}/codex-code-mode-host-${platform}.tar.gz";
      hash = hostHashes.${platform};
    };

    nativeBuildInputs = [ prev.makeWrapper ];
    dontUnpack = true;
    installPhase = ''
      runHook preInstall
      mkdir -p $out/bin
      tar -xzf $src -C $out/bin
      tar -xzf $hostSrc -C $out/bin
      mv $out/bin/codex-${platform} $out/bin/codex
      mv $out/bin/codex-code-mode-host-${platform} $out/bin/codex-code-mode-host
      chmod +x $out/bin/codex $out/bin/codex-code-mode-host
      wrapProgram $out/bin/codex --add-flags --no-daemon
      runHook postInstall
    '';

    meta = with prev.lib; {
      description = "Lightweight coding agent that runs in your terminal";
      homepage = "https://github.com/openai/codex";
      license = licenses.asl20;
      platforms = [ "aarch64-darwin" "x86_64-linux" ];
      mainProgram = "codex";
    };
  };
}
