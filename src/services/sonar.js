const BASE_URL = "https://sonarcloud.io";

export async function sonarRequest(
  endpoint,
  params,
  {
    token = process.env.SONAR_TOKEN,
    request = fetch
  } = {}
) {
  const url = new URL(endpoint, BASE_URL);

  if (url.origin !== BASE_URL) {
    throw new Error("Invalid SonarQube endpoint");
  }

  url.search = new URLSearchParams(params).toString();

  const headers = {
    Accept: "application/json"
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const response = await request(url, {
    headers,
    redirect: "error",
    signal: AbortSignal.timeout(30000)
  });

  if (!response.ok) {
    throw new Error(
      `SonarQube request failed: HTTP ${response.status}`
    );
  }

  return response.json();
}

export async function fetchSonarIssues(
  projectKey,
  options = {}
) {
  const result = await sonarRequest(
    "/api/issues/search",
    {
      componentKeys: projectKey,
      resolved: "false",
      ps: "100"
    },
    options
  );

  if (!Array.isArray(result.issues)) {
    throw new Error("Invalid SonarQube issue response");
  }

  return {
    total: result.total,
    issues: result.issues
  };
}

export async function fetchQualityGate(
  projectKey,
  options = {}
) {
  const result = await sonarRequest(
    "/api/qualitygates/project_status",
    { projectKey },
    options
  );

  const status = result.projectStatus?.status;

  if (typeof status !== "string") {
    throw new Error("Invalid quality gate response");
  }

  return {
    projectKey,
    status,
    passed: status === "OK",
    conditions: result.projectStatus.conditions ?? []
  };
}
