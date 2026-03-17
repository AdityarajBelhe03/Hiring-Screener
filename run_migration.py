import os
import subprocess
from dotenv import load_dotenv

load_dotenv(".env")
db_url = os.environ.get("SUPABASE_DB_URL")
if not db_url or not db_url.startswith("postgresql://"):
    print("Invalid or missing SUPABASE_DB_URL!")
    exit(1)

# Manually parse the URL to handle unescaped @ in passwords
# Format: postgresql://user:password@host:port/db
s = db_url[len("postgresql://"):]
try:
    userpass, host_port_db = s.rsplit("@", 1)
    user, password = userpass.split(":", 1)
    host_port, dbname = host_port_db.split("/", 1)
    
    if ":" in host_port:
        host, port = host_port.split(":", 1)
    else:
        host = host_port
        port = "5432"
except Exception as e:
    print(f"Failed to parse DB URL: {e}")
    exit(1)

schema_path = os.path.abspath("backend/db/schema.sql")

# Run docker with postgres directly using env vars
cmd = [
    "docker", "run", "--rm", 
    "-v", f"{schema_path}:/schema.sql:ro",
    "-e", f"PGPASSWORD={password}",
    "postgres:15-alpine", 
    "psql", "-h", host, "-p", port, "-U", user, "-d", dbname, "-f", "/schema.sql"
]

print(f"Connecting to {host}:{port} as {user}...")
res = subprocess.run(cmd)
exit(res.returncode)
