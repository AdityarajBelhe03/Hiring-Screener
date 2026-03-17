import psycopg2
import os

db_url = "postgresql://postgres.mqcnrwizfkdpdyaqfnzb:Adjmarvel@3000@aws-1-ap-northeast-1.pooler.supabase.com:5432/postgres"
try:
    conn = psycopg2.connect(db_url)
    cur = conn.cursor()
    cur.execute("INSERT INTO tenants (id, name) VALUES ('00000000-0000-0000-0000-000000000000', 'Default Test Tenant') ON CONFLICT (id) DO NOTHING;")
    conn.commit()
    print("Default tenant successfully inserted!")
    cur.close()
    conn.close()
except Exception as e:
    print(f"Failed to insert tenant: {e}")
