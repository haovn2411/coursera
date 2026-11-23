import { execFileSync } from 'node:child_process';

const [region, minor, ...extra] = process.argv.slice(2);
if (region === '--help' || !region || extra.length || (minor && !/^1\.\d+$/.test(minor))) {
  console.log(
    'Usage: node terraform/scripts/discover-eks-versions.mjs <aws-region> [kubernetes-minor]',
  );
  console.log(
    'Without a minor: list region-supported EKS versions. With a minor: list compatible add-on builds.',
  );
  console.log(
    'Read-only AWS calls; requires local AWS credentials. No files or infrastructure are changed.',
  );
  process.exit(region === '--help' ? 0 : 1);
}

function eks(operation, args = []) {
  return JSON.parse(
    execFileSync(
      'aws',
      ['eks', operation, '--region', region, '--output', 'json', '--no-cli-pager', ...args],
      {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 30000,
      },
    ),
  );
}

try {
  const versions = eks('describe-cluster-versions').clusterVersions ?? [];
  if (!minor) {
    console.log(
      JSON.stringify(
        versions.map(({ clusterVersion, status }) => ({ clusterVersion, status })),
        null,
        2,
      ),
    );
  } else {
    if (!versions.some(({ clusterVersion }) => clusterVersion === minor)) {
      throw new Error(`Kubernetes ${minor} is not in the EKS version list returned for ${region}.`);
    }
    const builds = {};
    for (const name of ['vpc-cni', 'kube-proxy', 'coredns']) {
      const response = eks('describe-addon-versions', [
        '--addon-name',
        name,
        '--kubernetes-version',
        minor,
      ]);
      builds[name] = (response.addons?.[0]?.addonVersions ?? []).map((entry) => ({
        version: entry.addonVersion,
        architectures: entry.architecture,
        defaultForMinor: entry.compatibilities.some(
          (item) => item.clusterVersion === minor && item.defaultVersion,
        ),
      }));
      if (!builds[name].length)
        throw new Error(`No compatible ${name} builds returned for ${minor}.`);
    }
    console.log(
      JSON.stringify(
        { region, kubernetes_version: minor, compatible_addon_builds: builds },
        null,
        2,
      ),
    );
    console.log(
      'Select exact builds in terraform.tfvars. Choose a released Cluster Autoscaler v' +
        minor +
        '.PATCH image separately.',
    );
  }
} catch (error) {
  if (error.stderr) process.stderr.write(error.stderr);
  else console.error(error.message);
  process.exitCode = 1;
}
