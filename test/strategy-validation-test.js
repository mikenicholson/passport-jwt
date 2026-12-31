var Strategy = require('../lib/strategy')
    , chai = require('chai')
    , test_data = require('./testdata')
    , sinon = require('sinon')
    , jwt = require('jsonwebtoken')
    , extract_jwt = require('../lib/extract_jwt');

describe('Strategy', function() {

    describe('calling JWT validation function', function() {
        var strategy;

        before(function(done) {
            verifyStub = sinon.stub();
            verifyStub.callsArgWith(1, null, {}, {});
            options = {};
            options.issuer = "TestIssuer";
            options.audience = "TestAudience";
            options.secretOrKey = 'secret';
            options.algorithms = ["HS256", "HS384"];
            options.ignoreExpiration = false;
            options.jsonWebTokenOptions = {
              clockTolerance: 10,
              maxAge: "1h",
            };
            options.jwtFromRequest = extract_jwt.fromAuthHeaderAsBearerToken();
            strategy = new Strategy(options, verifyStub);

            Strategy.JwtVerifier = sinon.stub();
            Strategy.JwtVerifier.callsArgWith(3, null, test_data.valid_jwt.payload);

            chai.passport.use(strategy)
                .success(function(u, i) {
                    done();
                })
                .req(function(req) {
                    req.headers['authorization'] = "bearer " + test_data.valid_jwt.token;
                })
                .authenticate();
        });


        it('should call with the right secret as an argument', function() {
            expect(Strategy.JwtVerifier.args[0][1]).to.equal('secret');
        });


        it('should call with the right issuer option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].issuer).to.equal('TestIssuer');
        });


        it('should call with the right audience option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].audience).to.equal('TestAudience');
        });

        it('should call with the right algorithms option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].algorithms).to.eql(["HS256", "HS384"]);
        });

        it('should call with the right ignoreExpiration option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].ignoreExpiration).to.be.false;
        });

        it('should call with the right maxAge option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].maxAge).to.equal('1h');
        });

        it('should call with the right clockTolerance option', function() {
            expect(Strategy.JwtVerifier.args[0][2]).to.be.an.object;
            expect(Strategy.JwtVerifier.args[0][2].clockTolerance).to.equal(10);
        });

    });


    describe('handling valid jwt', function() {
        var strategy, payload;

        before(function(done) {
            strategy = new Strategy({jwtFromRequest: extract_jwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'secret'}, function(jwt_payload, next) {
                payload = jwt_payload;
                next(null, {}, {});
            });

            // Mock successful verification
            Strategy.JwtVerifier = sinon.stub();
            Strategy.JwtVerifier.callsArgWith(3, null, test_data.valid_jwt.payload);

            chai.passport.use(strategy)
                .success(function(u, i) {
                    done();
                })
                .req(function(req) {
                    req.headers['authorization'] = "bearer " + test_data.valid_jwt.token;
                })
                .authenticate();
        });


        it('should call verify with the correct payload', function() {
            expect(payload).to.deep.equal(test_data.valid_jwt.payload);
        });


    });


    describe('handling failing jwt', function() {
        var strategy, info;
        var verify_spy = sinon.spy();

        before(function(done) {

            strategy = new Strategy({jwtFromRequest: extract_jwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'secret'}, verify_spy);

            // Mock errored verification
            Strategy.JwtVerifier = sinon.stub();
            Strategy.JwtVerifier.callsArgWith(3, new Error("jwt expired"), false);

            chai.passport.use(strategy)
                .fail(function(i) {
                    info = i;
                    done();
                })
                .req(function(req) {
                    req.headers['authorization'] = "bearer " + test_data.valid_jwt.token;
                })
                .authenticate();
        });


        it('should not call verify', function() {
            sinon.assert.notCalled(verify_spy);
        });


        it('should fail with error message.', function() {
            expect(info).to.be.an.object;
            expect(info.message).to.equal('jwt expired');
        });

    });


    describe('handling an invalid authentication header', function() {
        var strategy, info;
        var verify_spy = sinon.spy();

        before(function(done) {

            strategy = new Strategy({jwtFromRequest: extract_jwt.fromAuthHeaderAsBearerToken(), secretOrKey: 'secret'}, verify_spy);

            chai.passport.use(strategy)
                .fail(function(i) {
                    info = i;
                    done();
                })
                .req(function(req) {
                    req.headers['authorization'] = "malformed";
                })
                .authenticate();
        });


        it('should not call verify', function() {
            sinon.assert.notCalled(verify_spy);
        });


        it('should fail with error message.', function() {
            expect(info).to.be.an.object;
            expect(info).to.be.an.instanceof(Error);
        });

    });


    describe('verification options passed in jsonWebTokenOptions', function() {
        var stubbedVerifier, tokens;

        // Use the real verifier to check that tokens are actually accepted or rejected.
        before(function() {
            // jsonwebtoken 9 can't sign or verify without KeyObject, which Node.js 10 doesn't have.
            if (!require('crypto').KeyObject) {
                return this.skip();
            }
            tokens = {
                serviceB: jwt.sign({aud: 'service-b', iss: 'issuer-b'}, 'secret', {algorithm: 'HS512'}),
                expired: jwt.sign({exp: 1}, 'secret')
            };
            stubbedVerifier = Strategy.JwtVerifier;
            Strategy.JwtVerifier = require('../lib/verify_jwt');
        });

        after(function() {
            if (stubbedVerifier) {
                Strategy.JwtVerifier = stubbedVerifier;
            }
        });

        // Calls back with undefined if the token is accepted or the error message if it is rejected.
        function authenticate(options, token, done) {
            // Assertions must run outside of the strategy, which catches anything thrown by verify.
            var callback = function(message) {
                setImmediate(done, message);
            };
            options.secretOrKey = 'secret';
            options.jwtFromRequest = function() { return token; };
            chai.passport.use(new Strategy(options, function(payload, next) { next(null, {}); }))
                .success(function() { callback(); })
                .fail(function(err) { callback(err.message); })
                .error(function(err) { callback('unexpected error: ' + err); })
                .authenticate();
        }

        function expectResult(options, tokenName, expected) {
            return function(done) {
                authenticate(options, tokens[tokenName], function(message) {
                    if (expected) {
                        expect(message).to.match(expected);
                    } else {
                        expect(message).to.equal(undefined);
                    }
                    done();
                });
            };
        }

        it('should reject a token with the wrong audience',
            expectResult({jsonWebTokenOptions: {audience: 'service-a'}}, 'serviceB', /^jwt audience invalid/));

        it('should reject a token with the wrong issuer',
            expectResult({jsonWebTokenOptions: {issuer: 'issuer-a'}}, 'serviceB', /^jwt issuer invalid/));

        it('should reject a token signed with an algorithm that is not allowed',
            expectResult({jsonWebTokenOptions: {algorithms: ['HS256']}}, 'serviceB', /^invalid algorithm/));

        it('should accept a token which matches all of the options',
            expectResult({jsonWebTokenOptions: {audience: 'service-b', issuer: 'issuer-b', algorithms: ['HS512']}}, 'serviceB'));

        it('should not let a null top level option disable a check',
            expectResult({audience: null, jsonWebTokenOptions: {audience: 'service-a'}}, 'serviceB', /^jwt audience invalid/));

        it('should reject when only the jsonWebTokenOptions value matches',
            expectResult({audience: 'service-a', jsonWebTokenOptions: {audience: 'service-b'}}, 'serviceB', /^jwt audience invalid/));

        it('should accept when only the top level value matches',
            expectResult({audience: 'service-b', jsonWebTokenOptions: {audience: 'service-a'}}, 'serviceB'));

        // Honoring this would make applications which already set it start accepting expired tokens.
        it('should ignore ignoreExpiration',
            expectResult({jsonWebTokenOptions: {ignoreExpiration: true}}, 'expired', /^jwt expired/));
    });

});
