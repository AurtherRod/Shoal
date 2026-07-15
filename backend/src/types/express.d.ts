import 'express';

declare global {
  namespace Express {
    interface Request {
      userId?: string;
      workspace?: {
        id: string;
        user_id: string;
        slug: string;
        db_schema_name: string;
        db_role_name: string;
        created_at: Date;
        updated_at: Date;
      };
    }
  }
}
