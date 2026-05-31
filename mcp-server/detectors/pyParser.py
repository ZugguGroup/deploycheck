import sys
import ast
import json

# Safe references to AST classes for backward/forward compatibility
AST_Constant = getattr(ast, 'Constant', None)
AST_Str = getattr(ast, 'Str', None)
AST_Index = getattr(ast, 'Index', None)

class PythonASTAnalyzer(ast.NodeVisitor):
    def __init__(self):
        self.imports = []
        self.function_calls = []
        self.string_literals = []
        self.env_var_access = []
        self.hardcoded_ports = []

    def visit_Import(self, node):
        for name in node.names:
            self.imports.append(name.name)
        self.generic_visit(node)

    def visit_ImportFrom(self, node):
        module = node.module or ""
        for name in node.names:
            self.imports.append(f"{module}.{name.name}" if module else name.name)
        self.generic_visit(node)

    def visit_Constant(self, node):
        # Python 3.8+
        if AST_Constant and isinstance(node, AST_Constant):
            if isinstance(node.value, str):
                self.string_literals.append({
                    "value": node.value,
                    "line": getattr(node, 'lineno', 0)
                })
        self.generic_visit(node)

    def visit_Str(self, node):
        # Fallback for Python < 3.8
        if AST_Str and isinstance(node, AST_Str):
            self.string_literals.append({
                "value": node.s,
                "line": getattr(node, 'lineno', 0)
            })
        self.generic_visit(node)

    def visit_Call(self, node):
        func_name = self.get_func_name(node.func)
        if func_name:
            self.function_calls.append({
                "name": func_name,
                "line": getattr(node, 'lineno', 0)
            })

            # Check for os.environ.get('VAR') or os.getenv('VAR')
            if func_name in ("os.environ.get", "os.getenv"):
                if len(node.args) > 0:
                    first_arg = node.args[0]
                    var_name = None
                    if AST_Constant and isinstance(first_arg, AST_Constant):
                        var_name = first_arg.value
                    elif AST_Str and isinstance(first_arg, AST_Str):
                        var_name = first_arg.s
                    
                    if isinstance(var_name, str):
                        self.env_var_access.append({
                            "key": var_name,
                            "line": getattr(node, 'lineno', 0),
                            "method": func_name
                        })
            
            # Check for server launch calls with hardcoded ports (e.g. Flask/uvicorn/gunicorn)
            if func_name in ("app.run", "run", "uvicorn.run", "gunicorn.run"):
                port_val = None
                is_hardcoded = False
                
                # Check keyword arguments (e.g. port=5000)
                for kw in node.keywords:
                    if kw.arg == "port":
                        if AST_Constant and isinstance(kw.value, AST_Constant) and isinstance(kw.value.value, int):
                            port_val = kw.value.value
                            is_hardcoded = True
                        elif AST_Str and isinstance(kw.value, AST_Str) and kw.value.s.isdigit():
                            port_val = int(kw.value.s)
                            is_hardcoded = True
                        elif hasattr(ast, 'Num') and isinstance(kw.value, ast.Num):
                            port_val = int(kw.value.n)
                            is_hardcoded = True
                
                # Check positional arguments if no keyword arg found
                # Typically run(host, port) -> port is 2nd argument
                if not port_val and len(node.args) >= 2:
                    second_arg = node.args[1]
                    if AST_Constant and isinstance(second_arg, AST_Constant) and isinstance(second_arg.value, int):
                        port_val = second_arg.value
                        is_hardcoded = True
                    elif hasattr(ast, 'Num') and isinstance(second_arg, ast.Num):
                        port_val = int(second_arg.n)
                        is_hardcoded = True
                
                if is_hardcoded and port_val:
                    self.hardcoded_ports.append({
                        "port": port_val,
                        "line": getattr(node, 'lineno', 0)
                    })

        self.generic_visit(node)

    def visit_Subscript(self, node):
        # Check for os.environ['VAR']
        if isinstance(node.value, ast.Attribute):
            attr_name = self.get_func_name(node.value)
            if attr_name == "os.environ":
                var_name = None
                
                # Python 3.9+ AST slice directly holds the Constant node
                if AST_Constant and isinstance(node.slice, AST_Constant):
                    var_name = node.slice.value
                elif AST_Str and isinstance(node.slice, AST_Str):
                    var_name = node.slice.s
                # Python < 3.9 Index wrapping
                elif AST_Index and isinstance(node.slice, AST_Index):
                    val = node.slice.value
                    if AST_Constant and isinstance(val, AST_Constant):
                        var_name = val.value
                    elif AST_Str and isinstance(val, AST_Str):
                        var_name = val.s
                
                if isinstance(var_name, str):
                    self.env_var_access.append({
                        "key": var_name,
                        "line": getattr(node, 'lineno', 0),
                        "method": "os.environ[]"
                    })
        self.generic_visit(node)

    def get_func_name(self, node):
        if isinstance(node, ast.Name):
            return node.id
        elif isinstance(node, ast.Attribute):
            val = self.get_func_name(node.value)
            if val:
                return f"{val}.{node.attr}"
            return node.attr
        return None

def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "No file path provided"}))
        sys.exit(1)

    file_path = sys.argv[1]
    try:
        with open(file_path, "r", encoding="utf-8") as f:
            source = f.read()

        tree = ast.parse(source, filename=file_path)
        analyzer = PythonASTAnalyzer()
        analyzer.visit(tree)

        print(json.dumps({
            "imports": analyzer.imports,
            "functionCalls": analyzer.function_calls,
            "stringLiterals": analyzer.string_literals,
            "envVarAccess": analyzer.env_var_access,
            "hardcodedPorts": analyzer.hardcoded_ports
        }, indent=2))

    except Exception as e:
        print(json.dumps({"error": str(e)}))
        sys.exit(1)

if __name__ == "__main__":
    main()
