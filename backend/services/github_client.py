import os
import httpx
import asyncio
from datetime import datetime, timedelta
import base64

class GitHubClient:
    _seed_counter = 0

    def __init__(self):
        self.tokens = []

        # Supports both comma-separated GITHUB_PATS and indexed GITHUB_PAT_N vars.
        pat_blob = os.environ.get("GITHUB_PATS", "")
        if pat_blob:
            for pat in [p.strip() for p in pat_blob.split(",")]:
                if pat and not pat.startswith("#"):
                    self.tokens.append(pat)

        indexed = []
        for key, value in os.environ.items():
            if key.startswith("GITHUB_PAT_") and value and not value.startswith("#"):
                try:
                    idx = int(key.split("_")[-1])
                except ValueError:
                    idx = 999999
                indexed.append((idx, value))
        indexed.sort(key=lambda x: x[0])
        for _, token in indexed:
            if token not in self.tokens:
                self.tokens.append(token)

        # Seed each candidate/client on a different starting PAT to avoid
        # all branches hammering the same token first.
        if self.tokens:
            self.current_token_idx = GitHubClient._seed_counter % len(self.tokens)
            GitHubClient._seed_counter += 1
        else:
            self.current_token_idx = 0

    def _get_headers(self):
        if not self.tokens:
            return {}
        token = self.tokens[self.current_token_idx]
        self.current_token_idx = (self.current_token_idx + 1) % len(self.tokens)
        return {
            "Authorization": f"token {token}",
            "Accept": "application/vnd.github.v3+json",
            "X-GitHub-Api-Version": "2022-11-28"
        }

    async def _request(self, client: httpx.AsyncClient, method: str, url: str, **kwargs) -> dict | None:
        """Helper to make rate-limited and retried requests."""
        if not self.tokens:
            # If no tokens, try unauthenticated but will likely hit rate limit immediately
            kwargs["headers"] = {"Accept": "application/vnd.github.v3+json"}
        else:
            kwargs["headers"] = self._get_headers()

        retries = [1, 2, 4]
        for attempt, backoff in enumerate(retries + [0]):
            try:
                response = await client.request(method, url, **kwargs)
                if response.status_code == 200:
                    return response.json()
                elif response.status_code == 202:
                    # Retry after wait (sometimes stats compute)
                    await asyncio.sleep(3)
                    continue
                elif response.status_code in [404, 451, 403]:
                    if response.status_code == 403 and "rate limit" in response.text.lower():
                        # Rotate token or wait
                        if attempt < len(retries):
                            await asyncio.sleep(backoff)
                            kwargs["headers"] = self._get_headers()
                            continue
                    # Otherwise not found or blocked
                    return None
                else:
                    return None
            except Exception:
                if attempt < len(retries):
                    await asyncio.sleep(backoff)
                else:
                    return None
        return None

    async def extract_signals(self, username: str) -> dict:
        async with httpx.AsyncClient(timeout=10.0) as client:
            user_task = self._request(client, "GET", f"https://api.github.com/users/{username}")
            repos_task = self._request(client, "GET", f"https://api.github.com/users/{username}/repos?type=owner&per_page=100&sort=updated")
            
            # Commits in last 90 days
            ninety_days_ago = (datetime.now() - timedelta(days=90)).strftime("%Y-%m-%d")
            commits_q = f"author:{username} committer-date:>{ninety_days_ago}"
            commits_task = self._request(client, "GET", f"https://api.github.com/search/commits?q={commits_q}")

            # PRs merged
            prs_q = f"author:{username} type:pr is:merged"
            prs_task = self._request(client, "GET", f"https://api.github.com/search/issues?q={prs_q}")

            user_data, repos_data, commits_data, prs_data = await asyncio.gather(
                user_task, repos_task, commits_task, prs_task
            )

            if not user_data:
                return {} # Failed to fetch user or doesn't exist

            account_age_years = (datetime.now() - datetime.strptime(user_data["created_at"], "%Y-%m-%dT%H:%M:%SZ")).days / 365.0
            
            original_repos = []
            stars_best_repo = 0
            if repos_data and isinstance(repos_data, list):
                original_repos = [r for r in repos_data if not r.get("fork", False)]
                if original_repos:
                    stars_best_repo = max(r.get("stargazers_count", 0) for r in original_repos)

            prs_merged_total = prs_data.get("total_count", 0) if prs_data else 0
            commits_last_90_days = commits_data.get("total_count", 0) if commits_data else 0

            # Language Profile
            language_profile = {}
            for repo in original_repos:
                lang = repo.get("language")
                if not lang: continue
                lang = lang.lower()
                created_dt = datetime.strptime(repo["created_at"], "%Y-%m-%dT%H:%M:%SZ")
                size = repo.get("size", 0) * 1024 # KB to Bytes

                if lang not in language_profile:
                    language_profile[lang] = {"first_repo_date": created_dt, "repo_count": 0, "bytes": 0}
                
                if created_dt < language_profile[lang]["first_repo_date"]:
                    language_profile[lang]["first_repo_date"] = created_dt
                language_profile[lang]["repo_count"] += 1
                language_profile[lang]["bytes"] += size

            top_languages = sorted(language_profile.keys(), key=lambda k: language_profile[k]["bytes"], reverse=True)[:5]

            # Fetch Readmes and SBOMs for top 10 repos by pushed_at
            recent_repos = sorted(original_repos, key=lambda x: x.get("pushed_at", ""), reverse=True)[:10]
            
            readmes = []
            bom_packages = set()

            # Parallel sub-fetches
            readme_tasks = [self._request(client, "GET", f"https://api.github.com/repos/{username}/{repo['name']}/readme") for repo in recent_repos]
            # GitHub's Dependency Graph SBOM endpoint requires specific accept header
            # But it often 404s if the graph isn't enabled. We will just try.
            sbom_tasks = [self._request(client, "GET", f"https://api.github.com/repos/{username}/{repo['name']}/dependency-graph/sbom") for repo in recent_repos]

            readme_results = await asyncio.gather(*readme_tasks)
            sbom_results = await asyncio.gather(*sbom_tasks)

            for result in readme_results:
                if result and result.get("content"):
                    try:
                        readmes.append(base64.b64decode(result["content"]).decode("utf-8", errors="ignore"))
                    except:
                        pass
            
            for result in sbom_results:
                if result and result.get("sbom"):
                    # The root package in the SBOM is traditionally the first element or defined in describes
                    root_id = result["sbom"].get("documentDescribes", [""])[0] 
                    
                    # Create a set of direct dependencies based on 'relationships'
                    direct_dep_ids = set()
                    for rel in result["sbom"].get("relationships", []):
                        if rel.get("relationshipType") == "DEPENDS_ON" and rel.get("elementId") == root_id:
                            direct_dep_ids.add(rel.get("relatedElement"))
                    
                    for component in result["sbom"].get("packages", []):
                        if "name" in component:
                            # Only add if it's a direct dependency (or if relationship data is entirely missing, fallback to adding all to be safe though usually GH provides it)
                            if not direct_dep_ids or component.get("SPDXID") in direct_dep_ids:
                                bom_packages.add(component["name"].lower())

            # Convert datetime to string for JSON serialization
            for lang in language_profile:
                language_profile[lang]["first_repo_date"] = language_profile[lang]["first_repo_date"].isoformat()

            return {
                "account_age_years": account_age_years,
                "original_repos": len(original_repos),
                "stars_best_repo": stars_best_repo,
                "prs_merged_total": prs_merged_total,
                "commits_last_90_days": commits_last_90_days,
                "top_languages": top_languages,
                "language_profile": language_profile,
                "dependency_stack": list(bom_packages),
                "recent_readmes": readmes
            }
