import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import javax.lang.model.element.*;
import javax.tools.*;
import com.sun.source.tree.*;
import com.sun.source.util.*;

class JavaSeFacts {
    public static void main(String[] args) throws Exception {
        var bytes = System.in.readNBytes(65537);
        if (bytes.length > 65536 || args.length != 1) System.exit(2);
        var source = new SimpleJavaFileObject(URI.create("string:///Example.java"), JavaFileObject.Kind.SOURCE) {
            public CharSequence getCharContent(boolean ignored) { return new String(bytes, StandardCharsets.UTF_8); }
        };
        var diagnostics = new DiagnosticCollector<JavaFileObject>();
        var compiler = ToolProvider.getSystemJavaCompiler();
        try (var files = compiler.getStandardFileManager(diagnostics, Locale.ROOT, StandardCharsets.UTF_8)) {
            var task = (JavacTask) compiler.getTask(null, files, diagnostics,
                List.of("--release", args[0], "-proc:none", "-classpath", ""), null, List.of(source));
            var units = task.parse();
            task.analyze();
            if (diagnostics.getDiagnostics().stream().anyMatch(d -> d.getKind() == Diagnostic.Kind.ERROR)) System.exit(1);
            var facts = new TreeSet<String>();
            var trees = Trees.instance(task);
            for (var unit : units) new TreePathScanner<Void, Void>() {
                public Void visitClass(ClassTree node, Void unused) {
                    if (node.getKind() == Tree.Kind.CLASS) {
                        facts.add("class");
                        if (node.getExtendsClause() != null) facts.add("inheritance");
                        if (node.getImplementsClause().size() >= 2 && node.getModifiers().getFlags().contains(Modifier.ABSTRACT))
                            facts.add("abstract-two-interfaces");
                    }
                    if (node.getKind() == Tree.Kind.INTERFACE) facts.add("interface");
                    if (!node.getTypeParameters().isEmpty()) facts.add("generics");
                    return super.visitClass(node, unused);
                }
                public Void visitVariable(VariableTree node, Void unused) {
                    var element = trees.getElement(getCurrentPath());
                    if (element != null && element.getKind() == ElementKind.FIELD && element.getModifiers().contains(Modifier.PRIVATE))
                        facts.add("private-field");
                    return super.visitVariable(node, unused);
                }
                public Void visitMethod(MethodTree node, Void unused) {
                    if (node.getReturnType() == null && trees.getSourcePositions().getEndPosition(unit, node) >= 0)
                        facts.add("constructor");
                    if (!node.getTypeParameters().isEmpty()) facts.add("generics");
                    var element = trees.getElement(getCurrentPath());
                    if (element != null && element.getAnnotationMirrors().stream().anyMatch(a -> a.getAnnotationType().toString().equals("java.lang.Override"))) facts.add("override");
                    if (node.getModifiers().getFlags().contains(Modifier.STATIC)) facts.add("static-method");
                    return super.visitMethod(node, unused);
                }
                public Void visitParameterizedType(ParameterizedTypeTree node, Void unused) {
                    facts.add("generics");
                    return super.visitParameterizedType(node, unused);
                }
                public Void visitCatch(CatchTree node, Void unused) {
                    facts.add("catch");
                    return super.visitCatch(node, unused);
                }
                public Void visitMethodInvocation(MethodInvocationTree node, Void unused) {
                    var method = trees.getElement(getCurrentPath());
                    if (method != null && method.getEnclosingElement() instanceof TypeElement owner) {
                        var name = owner.getQualifiedName().toString();
                        if (name.startsWith("java.util.stream.")) facts.add("streams");
                        if (name.startsWith("java.util.concurrent.")) facts.add("concurrency");
                        if (Set.of("java.util.List", "java.util.Set", "java.util.Map", "java.util.Collections").contains(name))
                            facts.add("collections");
                    }
                    return super.visitMethodInvocation(node, unused);
                }
            }.scan(unit, null);
            System.out.println(HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes)));
            facts.forEach(System.out::println);
        }
    }
}
