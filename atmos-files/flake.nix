{
  description = "Atmos Files: Atmos's file manager as an app of its own";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      each = f: nixpkgs.lib.genAttrs systems (system: f nixpkgs.legacyPackages.${system});
    in
    {
      packages = each (pkgs: {
        default = pkgs.callPackage ./nix/package.nix { };
        atmos-files = self.packages.${pkgs.stdenv.hostPlatform.system}.default;
      });

      apps = each (pkgs: {
        default = {
          type = "app";
          program = nixpkgs.lib.getExe self.packages.${pkgs.stdenv.hostPlatform.system}.default;
        };
      });

      # pkgs.atmos-files, for a system's configuration.
      overlays.default = final: _prev: { atmos-files = final.callPackage ./nix/package.nix { }; };

      devShells = each (pkgs: { default = import ./shell.nix { inherit pkgs; }; });
    };
}
