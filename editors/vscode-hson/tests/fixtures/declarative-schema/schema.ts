import { Hson } from "hson-live";

export const UserSchema = Hson.schema`<hson:schema:data <defs <'Age' <number> 'User' <object <'age' <ref "Age">>>>> <object <'user' <ref "User">>>>`;
