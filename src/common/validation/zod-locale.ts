import { z } from 'zod';

// Validation messages in `details[].message` are shown to users, who read
// Vietnamese (api-spec.md section 1.5). Imported once by AppModule.
z.config(z.locales.vi());
