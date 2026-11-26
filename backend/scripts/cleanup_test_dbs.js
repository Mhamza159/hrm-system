import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config();

async function cleanup() {
  await mongoose.connect(process.env.MONGO_URI);
  const admin = mongoose.connection.db.admin();
  const dbs = await admin.listDatabases();
  console.log('Total databases in cluster:', dbs.databases.length);
  let dropped = 0;
  for (const d of dbs.databases) {
    if (d.name.includes('test') || d.name.includes('p42') || d.name.includes('vitest')) {
      console.log('Dropping test db:', d.name);
      const conn = mongoose.connection.useDb(d.name);
      await conn.dropDatabase();
      dropped++;
    }
  }
  console.log(`Successfully dropped ${dropped} test databases and freed collections.`);
  await mongoose.disconnect();
}

cleanup().catch(console.error);
