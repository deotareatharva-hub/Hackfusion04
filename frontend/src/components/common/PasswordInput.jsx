import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { Input } from "./FormFields";

// Password field with a show/hide toggle.
function PasswordInput(props) {
    const [visible, setVisible] = useState(false);
    return (
        <Input
            {...props}
            type={visible ? "text" : "password"}
            icon={Lock}
            right={
                <button
                    type="button"
                    onClick={() => setVisible((v) => !v)}
                    aria-label={visible ? "Hide password" : "Show password"}
                    className="rounded-lg p-1.5 text-slate-400 hover:text-sage"
                >
                    {visible ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
            }
        />
    );
}

export default PasswordInput;
