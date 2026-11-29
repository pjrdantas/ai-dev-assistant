import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import javax.tools.*;

class JavaBuildFixture {
    public static void main(String[] args) throws Exception {
        var input = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8));
        var sources = new ArrayList<JavaFileObject>();
        for (var name : List.of("Service", "ServiceTest")) {
            var source = new String(Base64.getDecoder().decode(input.readLine()), StandardCharsets.UTF_8);
            sources.add(new SimpleJavaFileObject(URI.create("string:///" + name + ".java"), JavaFileObject.Kind.SOURCE) {
                public CharSequence getCharContent(boolean ignored) { return source; }
            });
        }
        var compiler = ToolProvider.getSystemJavaCompiler();
        var classes = new HashMap<String, ByteArrayOutputStream>();
        try (var files = new ForwardingJavaFileManager<>(compiler.getStandardFileManager(null, Locale.ROOT, StandardCharsets.UTF_8)) {
            public JavaFileObject getJavaFileForOutput(Location location, String name, JavaFileObject.Kind kind, FileObject sibling) {
                return new SimpleJavaFileObject(URI.create("mem:///" + name.replace('.', '/') + kind.extension), kind) {
                    public OutputStream openOutputStream() {
                        var stream = new ByteArrayOutputStream();
                        classes.put(name, stream);
                        return stream;
                    }
                };
            }
        }) {
            if (!compiler.getTask(null, files, null, List.of("--release", "21", "-proc:none", "-classpath", ""), null, sources).call()) {
                System.out.println("BUILD_FAILED");
                System.exit(2);
            }
        }
        var loader = new ClassLoader(null) {
            protected Class<?> findClass(String name) throws ClassNotFoundException {
                var bytes = classes.get(name);
                if (bytes == null) throw new ClassNotFoundException(name);
                var data = bytes.toByteArray();
                return defineClass(name, data, 0, data.length);
            }
        };
        try {
            loader.loadClass("ServiceTest").getMethod("verify").invoke(null);
            System.out.println("BUILD_PASSED TESTS_PASSED=1");
        } catch (java.lang.reflect.InvocationTargetException failure) {
            System.out.println("BUILD_PASSED TESTS_FAILED=1");
            System.exit(3);
        }
    }
}
